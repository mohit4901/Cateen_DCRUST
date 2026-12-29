import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import path from 'path';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { getDbHealth } from './config/db.js';
import { getRedisHealth } from './config/redis.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { csrfOriginCheck } from './middleware/csrf.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { uploadRootDir } from './middleware/upload.js';
import { OutboxEvent } from './models/OutboxEvent.js';
import { WorkerHeartbeat } from './models/WorkerHeartbeat.js';

import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import categoriesRoutes from './modules/categories/categories.routes.js';
import menuRoutes from './modules/menu/menu.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import paymentsRoutes from './modules/payments/payments.routes.js';
import refundsRoutes from './modules/refunds/refunds.routes.js';
import notificationsRoutes from './modules/notifications/notifications.routes.js';
import recommendationsRoutes from './modules/recommendations/recommendations.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.corsOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  if (!env.isTest) {
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url.startsWith('/api/health') } }));
  }

  // Capture raw body for Razorpay webhook HMAC-SHA256 verification
  app.use(
    express.json({
      limit: '1mb',
      verify(req, _res, buf) {
        if (req.originalUrl && req.originalUrl.startsWith('/api/payments/webhook')) {
          req.rawBody = buf;
        }
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfOriginCheck);

  // Serve uploaded food item images safely
  app.use('/uploads', express.static(path.resolve(uploadRootDir), { maxAge: '7d' }));

  // Health endpoints for API, MongoDB, Redis, and background worker/outbox
  async function getWorkerHealth() {
    const staleThreshold = new Date(Date.now() - 60 * 1000);
    const workers = await WorkerHeartbeat.find({ lastBeatAt: { $gte: staleThreshold } })
      .sort({ lastBeatAt: -1 })
      .lean();
    return {
      ok: workers.length > 0,
      activeCount: workers.length,
      workers: workers.map((w) => ({
        workerId: w.workerId,
        mode: w.mode,
        lastBeatAt: w.lastBeatAt,
        processedOutboxCount: w.processedOutboxCount,
      })),
    };
  }

  app.get('/api/health', async (_req, res) => {
    const db = getDbHealth();
    const redis = getRedisHealth();
    let outbox = { pending: 0, failed: 0 };
    let worker = { ok: false, activeCount: 0, workers: [] };
    if (db.ok) {
      try {
        const [pending, failed, wh] = await Promise.all([
          OutboxEvent.countDocuments({ status: 'PENDING' }),
          OutboxEvent.countDocuments({ status: 'FAILED' }),
          getWorkerHealth(),
        ]);
        outbox = { pending, failed };
        worker = wh;
      } catch {
        // Ignore transient health query errors
      }
    }

    const ok = db.ok;
    res.status(ok ? 200 : 503).json({
      ok,
      service: 'night-canteen-api',
      time: new Date().toISOString(),
      db,
      redis,
      worker,
      outbox,
      integrations: {
        razorpayConfigured: env.razorpayConfigured,
        pushConfigured: env.pushConfigured,
        aiConfigured: env.aiConfigured,
        smsConfigured: env.smsConfigured,
      },
    });
  });

  app.get('/api/health/db', (_req, res) => {
    const db = getDbHealth();
    res.status(db.ok ? 200 : 503).json(db);
  });

  app.get('/api/health/redis', (_req, res) => {
    const redis = getRedisHealth();
    res.status(redis.ok || !redis.configured ? 200 : 503).json(redis);
  });

  app.get('/api/health/worker', async (_req, res) => {
    if (!getDbHealth().ok) return res.status(503).json({ ok: false, status: 'db_disconnected' });
    const worker = await getWorkerHealth();
    return res.status(worker.ok ? 200 : 503).json(worker);
  });

  // Rate limit API routes
  app.use('/api', apiLimiter);

  // Modular domain routers
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/categories', categoriesRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/refunds', refundsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/recommendations', recommendationsRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
