import { Router } from 'express';
import { z } from 'zod';
import {
  PushSubscription,
  NotificationDelivery,
  Order,
} from '../../models/index.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { actionLimiter } from '../../middleware/rateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { env } from '../../config/env.js';
import { NOTIFICATION_TYPES, ORDER_STATUS, ROLES } from '../../utils/constants.js';
import { Errors } from '../../utils/errors.js';
import {
  sendPushToSubscription,
  consumeNotificationActionToken,
  dispatchAdminNewOrderPush,
} from '../../services/pushService.js';
import { transitionOrderStatus } from '../../services/orderTransitionService.js';

const router = Router();

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url(),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().min(10),
      auth: z.string().min(6),
    }),
  }),
  deviceLabel: z.string().trim().max(80).optional(),
});

const actionSchema = z.object({
  actionToken: z.string().min(16),
  action: z.enum(['ACCEPT', 'REJECT']),
  reason: z.string().trim().max(250).optional(),
  estimatedPrepMinutes: z.coerce.number().int().min(1).max(180).optional(),
});

// Public VAPID key endpoint (public key is safe to share with browsers)
router.get('/vapid-public-key', (_req, res) => {
  res.json({
    configured: env.pushConfigured,
    publicKey: env.pushConfigured ? env.VAPID_PUBLIC_KEY : null,
  });
});

// Save or refresh a PushSubscription for the authenticated user/admin
router.post(
  '/subscribe',
  authenticate,
  validate(subscribeSchema),
  asyncHandler(async (req, res) => {
    const { subscription, deviceLabel } = req.body;
    const doc = await PushSubscription.findOneAndUpdate(
      { endpoint: subscription.endpoint },
      {
        $set: {
          userId: req.user._id,
          role: req.user.role,
          expirationTime: subscription.expirationTime ?? null,
          keys: subscription.keys,
          deviceLabel: deviceLabel || 'Browser Device',
          userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
          isActive: true,
          failureCount: 0,
          lastError: null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(201).json({
      subscription: {
        _id: doc._id,
        deviceLabel: doc.deviceLabel,
        isActive: doc.isActive,
        updatedAt: doc.updatedAt,
      },
    });
  })
);

router.post(
  '/unsubscribe',
  authenticate,
  asyncHandler(async (req, res) => {
    const { endpoint } = req.body || {};
    if (endpoint) {
      await PushSubscription.updateOne(
        { endpoint, userId: req.user._id },
        { $set: { isActive: false } }
      );
    }
    res.json({ ok: true });
  })
);

router.get(
  '/devices',
  authenticate,
  asyncHandler(async (req, res) => {
    const filter =
      req.user.role === ROLES.ADMIN
        ? { role: ROLES.ADMIN }
        : { userId: req.user._id };
    const devices = await PushSubscription.find(filter)
      .select('deviceLabel isActive lastDeliveredAt lastError lastErrorAt failureCount userAgent createdAt updatedAt')
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();
    res.json({
      configured: env.pushConfigured,
      devices,
    });
  })
);

router.delete(
  '/devices/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await PushSubscription.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  })
);

// Admin: send real test push notification to all active admin devices
router.post(
  '/test',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!env.pushConfigured) {
      throw Errors.serviceUnavailable(
        'VAPID keys are not configured on the server. Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT.',
        'VAPID_NOT_CONFIGURED'
      );
    }

    const subs = await PushSubscription.find({ role: ROLES.ADMIN, isActive: true });
    if (subs.length === 0) {
      throw Errors.badRequest('No active admin push subscriptions found. Enable notifications first.');
    }

    const results = [];
    for (const sub of subs) {
      const r = await sendPushToSubscription({
        subscription: sub,
        payload: {
          type: NOTIFICATION_TYPES.ADMIN_TEST,
          title: 'Night Canteen Test Alert',
          body: `Push notifications are active on "${sub.deviceLabel}". You'll get paid orders here even when the tab is closed.`,
          url: '/',
          tag: 'nc-test',
          icon: '/icons/icon-192.png',
          badge: '/icons/badge-72.png',
          timestamp: Date.now(),
        },
        type: NOTIFICATION_TYPES.ADMIN_TEST,
        dedupeKey: `push:test:${sub._id}:${Date.now()}`,
      });
      results.push({ deviceLabel: sub.deviceLabel, ok: Boolean(r.ok), statusCode: r.delivery?.httpStatus, error: r.delivery?.lastError });
    }

    res.json({ results });
  })
);

/**
 * Interactive Service Worker Notification Action Endpoint.
 * Secured via short-lived, single-use, order-specific, subscription-bound actionToken.
 * NEVER uses a long-lived JWT inside a push payload.
 */
router.post(
  '/action',
  actionLimiter,
  validate(actionSchema),
  asyncHandler(async (req, res) => {
    const { actionToken, action, reason, estimatedPrepMinutes } = req.body;

    const redeemed = await consumeNotificationActionToken({
      rawToken: actionToken,
      action,
    });

    if (!redeemed.ok) {
      const status =
        redeemed.code === 'TOKEN_ALREADY_USED' ? 409 : redeemed.code === 'TOKEN_EXPIRED' ? 410 : 403;
      return res.status(status).json({
        error: { code: redeemed.code, message: redeemed.message },
        orderId: redeemed.orderId || null,
        fallbackUrl: redeemed.orderId ? `/orders/${redeemed.orderId}` : '/',
      });
    }

    const toStatus = action === 'ACCEPT' ? ORDER_STATUS.ACCEPTED : ORDER_STATUS.REJECTED;
    try {
      const { order } = await transitionOrderStatus({
        orderId: redeemed.orderId,
        toStatus,
        adminId: redeemed.adminId,
        estimatedPrepMinutes: estimatedPrepMinutes ?? null,
        rejectionReason: reason || 'Rejected from lock-screen notification',
        source: 'PUSH_ACTION',
        ip: req.ip,
      });

      return res.json({
        ok: true,
        action,
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        status: order.status,
        estimatedPrepMinutes: order.estimatedPrepMinutes,
      });
    } catch (err) {
      return res.status(err.statusCode || 409).json({
        error: { code: err.code || 'TRANSITION_FAILED', message: err.message },
        orderId: String(redeemed.orderId),
        fallbackUrl: `/orders/${redeemed.orderId}`,
      });
    }
  })
);

// Admin: inspect failed deliveries & retry
router.get(
  '/deliveries',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = req.query.status ? { status: req.query.status } : {};
    const deliveries = await NotificationDelivery.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ deliveries });
  })
);

router.post(
  '/retry-order/:orderId',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);
    if (!order) throw Errors.notFound('Order not found');
    const result = await dispatchAdminNewOrderPush(
      {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        customerName: order.customerSnapshot.fullName,
        hostelName: order.customerSnapshot.hostelName,
        roomNumber: order.customerSnapshot.roomNumber,
        items: order.items,
        totalAmount: order.totalAmount,
        availabilityConflictOnCapture: order.availabilityConflictOnCapture,
      },
      { throwOnTransientFailure: false }
    );
    res.json(result);
  })
);

export default router;
