import { Router } from 'express';
import { z } from 'zod';
import { Order, AuditLog, OutboxEvent, WebhookEvent } from '../../models/index.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ORDER_STATUS, PAYMENT_STATUS, SOCKET_EVENTS } from '../../utils/constants.js';
import { getCanteenStatusInfo, getOrCreateSettings } from '../../services/settingsService.js';
import { evaluateCanteenStatus } from '../../utils/serviceDate.js';
import { emitRealtime } from '../../services/eventBus.js';
import { logAudit } from '../../services/auditService.js';

const router = Router();

const settingsSchema = z.object({
  canteenName: z.string().trim().min(2).max(60).optional(),
  tagline: z.string().trim().max(120).optional(),
  openTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  closeTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  isPaused: z.boolean().optional(),
  pauseMessage: z.string().trim().max(200).optional(),
  forceOpenOverride: z.boolean().optional(),
  holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(60).optional(),
  defaultPrepTimeMinutes: z.coerce.number().int().min(5).max(90).optional(),
  maxActiveOrders: z.coerce.number().int().min(1).max(500).optional(),
  packagingFee: z.coerce.number().min(0).max(100).optional(),
  deliveryFee: z.coerce.number().min(0).max(100).optional(),
  hostels: z.array(z.string().trim().min(2).max(80)).max(40).optional(),
});

// Public settings/status for student home screen
router.get(
  '/public/status',
  asyncHandler(async (_req, res) => {
    const { settings, status } = await getCanteenStatusInfo();
    res.json({
      canteenName: settings.canteenName,
      tagline: settings.tagline,
      packagingFee: settings.packagingFee,
      deliveryFee: settings.deliveryFee,
      hostels: settings.hostels,
      status,
    });
  })
);

// Admin overview KPIs for current night service session
router.get(
  '/overview',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { settings, status: canteenStatus } = await getCanteenStatusInfo();
    const serviceDate = req.query.serviceDate || canteenStatus.serviceDate;

    const orders = await Order.find({
      serviceDate,
      status: { $ne: ORDER_STATUS.PAYMENT_PENDING },
    })
      .select('status paymentStatus totalAmount acceptedAt readyAt paidAt createdAt')
      .lean();

    const counts = {
      totalOrders: 0,
      awaitingAcceptance: 0,
      accepted: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      rejected: 0,
      cancelled: 0,
    };
    let revenueCaptured = 0;
    let prepTimeSum = 0;
    let prepTimeCount = 0;

    for (const o of orders) {
      if (o.status !== ORDER_STATUS.CANCELLED) counts.totalOrders += 1;
      if (o.status === ORDER_STATUS.PAID_AWAITING_ACCEPTANCE) counts.awaitingAcceptance += 1;
      else if (o.status === ORDER_STATUS.ACCEPTED) counts.accepted += 1;
      else if (o.status === ORDER_STATUS.PREPARING) counts.preparing += 1;
      else if (o.status === ORDER_STATUS.READY) counts.ready += 1;
      else if (o.status === ORDER_STATUS.COMPLETED) counts.completed += 1;
      else if (o.status === ORDER_STATUS.REJECTED) counts.rejected += 1;
      else if (o.status === ORDER_STATUS.CANCELLED) counts.cancelled += 1;

      if (o.paymentStatus === PAYMENT_STATUS.CAPTURED) {
        revenueCaptured += o.totalAmount;
      }

      if (o.acceptedAt && o.readyAt) {
        const diffMin = (new Date(o.readyAt) - new Date(o.acceptedAt)) / 60000;
        if (diffMin > 0 && diffMin < 180) {
          prepTimeSum += diffMin;
          prepTimeCount += 1;
        }
      }
    }

    const avgPrepMinutes = prepTimeCount > 0 ? Math.round(prepTimeSum / prepTimeCount) : settings.defaultPrepTimeMinutes;

    const [outboxPending, outboxFailed] = await Promise.all([
      OutboxEvent.countDocuments({ status: 'PENDING' }),
      OutboxEvent.countDocuments({ status: 'FAILED' }),
    ]);

    res.json({
      serviceDate,
      canteenStatus,
      kpis: {
        ...counts,
        revenueCaptured: Math.round(revenueCaptured * 100) / 100,
        avgPrepMinutes,
      },
      reliability: {
        outboxPending,
        outboxFailed,
      },
    });
  })
);

router.get(
  '/settings',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const settings = await getOrCreateSettings();
    const status = evaluateCanteenStatus(settings);
    res.json({ settings, status });
  })
);

router.patch(
  '/settings',
  authenticate,
  requireAdmin,
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateSettings();
    Object.assign(settings, req.body);
    settings.updatedBy = req.user._id;
    settings.statusVersion = (settings.statusVersion || 1) + 1;
    await settings.save();

    const status = evaluateCanteenStatus(settings);
    emitRealtime(SOCKET_EVENTS.CANTEEN_STATUS_UPDATED, {
      status,
      statusVersion: settings.statusVersion,
      packagingFee: settings.packagingFee,
      deliveryFee: settings.deliveryFee,
    });

    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'SETTINGS_UPDATED',
      resourceType: 'CanteenSettings',
      resourceId: settings._id,
      details: req.body,
      ip: req.ip,
    });

    res.json({ settings, status });
  })
);

router.get(
  '/audit-logs',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const logs = await AuditLog.find()
      .populate('actorId', 'fullName mobile role')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ logs });
  })
);

router.get(
  '/webhooks',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const events = await WebhookEvent.find().sort({ createdAt: -1 }).limit(50).lean();
    res.json({ events });
  })
);

export default router;
