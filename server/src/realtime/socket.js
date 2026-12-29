import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { createRedisConnection } from '../config/redis.js';
import { logger } from '../config/logger.js';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { ROLES, SOCKET_EVENTS } from '../utils/constants.js';
import { domainEvents } from '../services/eventBus.js';
import { AUTH_COOKIE_NAME } from '../middleware/auth.js';

let ioInstance = null;

function parseCookies(cookieHeader = '') {
  const map = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    map[key] = decodeURIComponent(val);
  }
  return map;
}

export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  // Prepare Redis adapter for horizontal scaling when REDIS_URL is configured
  if (env.redisConfigured) {
    try {
      const pubClient = createRedisConnection();
      const subClient = createRedisConnection();
      io.adapter(createAdapter(pubClient, subClient));
      logger.info('Socket.IO Redis adapter enabled');
    } catch (err) {
      logger.warn({ err: err.message }, 'Socket.IO Redis adapter failed; running single-node');
    }
  }

  // Authenticate socket connection (public guests may still join `menu:public` only)
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const rawToken =
        socket.handshake.auth?.token ||
        cookies[AUTH_COOKIE_NAME] ||
        null;

      if (!rawToken) {
        socket.data.user = null;
        return next();
      }

      const decoded = jwt.verify(rawToken, env.JWT_SECRET);
      const user = await User.findById(decoded.sub).select('role fullName isActive').lean();
      if (!user || !user.isActive) {
        socket.data.user = null;
        return next();
      }

      socket.data.user = {
        id: String(user._id),
        role: user.role,
        fullName: user.fullName,
      };
      return next();
    } catch {
      // Do not block public menu viewers if their token expired
      socket.data.user = null;
      return next();
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;

    // Everyone may subscribe to public live menu availability updates (no PII)
    socket.join('menu:public');

    // Authenticated users automatically join their own private room only
    if (user) {
      socket.join(`user:${user.id}`);
      if (user.role === ROLES.ADMIN) {
        socket.join('canteen:main');
      }
    }

    // Authorize room joins strictly server-side — never trust client-supplied userId/role
    socket.on('order:subscribe', async (orderId, ack) => {
      try {
        if (!user || !orderId || !/^[0-9a-fA-F]{24}$/.test(String(orderId))) {
          return ack?.({ ok: false, error: 'Unauthorized' });
        }
        if (user.role === ROLES.ADMIN) {
          socket.join(`order:${orderId}`);
          return ack?.({ ok: true });
        }
        const order = await Order.findById(orderId).select('userId').lean();
        if (!order || String(order.userId) !== user.id) {
          return ack?.({ ok: false, error: 'Forbidden' });
        }
        socket.join(`order:${orderId}`);
        return ack?.({ ok: true });
      } catch {
        return ack?.({ ok: false, error: 'Failed to join order room' });
      }
    });

    socket.on('order:unsubscribe', (orderId) => {
      if (orderId) socket.leave(`order:${orderId}`);
    });
  });

  // Bridge domain events -> authorized Socket.IO rooms
  const handler = ({ eventName, payload }) => {
    if (eventName === SOCKET_EVENTS.MENU_AVAILABILITY_UPDATED) {
      io.to('menu:public').emit(eventName, payload);
      return;
    }
    if (eventName === SOCKET_EVENTS.CANTEEN_STATUS_UPDATED) {
      io.to('menu:public').emit(eventName, payload);
      io.to('canteen:main').emit(eventName, payload);
      return;
    }
    if (payload?.order) {
      const ord = payload.order;
      io.to('canteen:main').emit(eventName, payload);
      io.to(`user:${ord.userId}`).emit(eventName, payload);
      io.to(`order:${ord._id}`).emit(eventName, payload);
    }
  };

  domainEvents.removeAllListeners('realtime');
  domainEvents.on('realtime', handler);

  ioInstance = io;
  return io;
}

export function getIO() {
  return ioInstance;
}
