import {
  PushSubscription,
  NotificationActionToken,
  NotificationDelivery,
  Order,
} from '../models/index.js';
import { initWebPush, webpush } from '../config/webpush.js';
import { env } from '../config/env.js';
import { NOTIFICATION_TYPES, ROLES } from '../utils/constants.js';
import { generateOpaqueToken, sha256Hex } from '../utils/crypto.js';
import { logger } from '../config/logger.js';

/**
 * Create a short-lived, single-use, order-specific, subscription-bound action token.
 * Embedded in Web Push notification actions instead of any long-lived JWT.
 */
export async function createNotificationActionToken({
  orderId,
  adminId,
  subscriptionId,
  ttlMinutes = env.ACTION_TOKEN_TTL_MINUTES,
}) {
  const rawToken = generateOpaqueToken(28);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

  await NotificationActionToken.create({
    tokenHash,
    orderId,
    adminId,
    subscriptionId,
    allowedActions: ['ACCEPT', 'REJECT'],
    expiresAt,
  });

  return rawToken;
}

/**
 * Build concise lock-screen-friendly notification text matching spec:
 * Title: NEW ORDER #148
 * Body:
 *   Neha Kumari
 *   Gargi Hostel · Room 204
 *   1x Chowmein Roll
 *   2x Fries
 *   Total: ₹130
 */
export function formatAdminNewOrderNotification(orderPayload) {
  const itemsLines = (orderPayload.items || [])
    .slice(0, 4)
    .map((i) => `${i.quantity}x ${i.name}`);
  if ((orderPayload.items || []).length > 4) {
    itemsLines.push(`+${orderPayload.items.length - 4} more item(s)`);
  }

  const lines = [
    orderPayload.customerName,
    `${orderPayload.hostelName} · Room ${orderPayload.roomNumber}`,
    ...itemsLines,
    `Total: ₹${orderPayload.totalAmount}`,
  ];

  if (orderPayload.availabilityConflictOnCapture) {
    lines.unshift('⚠ Item became SOLD OUT during payment');
  }

  return {
    title: `NEW ORDER ${orderPayload.orderNumber || ''}`.trim(),
    body: lines.join('\n'),
  };
}

/**
 * Send a single Web Push payload and persist delivery audit + auto-deactivate 404/410 endpoints.
 */
export async function sendPushToSubscription({
  subscription,
  payload,
  type,
  orderId = null,
  dedupeKey,
  webPushClient = webpush,
}) {
  const existing = await NotificationDelivery.findOne({ dedupeKey });
  if (existing && existing.status === 'SENT') {
    return { skipped: true, delivery: existing };
  }

  const delivery = await NotificationDelivery.findOneAndUpdate(
    { dedupeKey },
    {
      $setOnInsert: {
        type,
        orderId,
        recipientUserId: subscription.userId,
        subscriptionId: subscription._id,
        dedupeKey,
        title: payload.title,
        body: payload.body,
        status: 'PENDING',
      },
      $inc: { attempts: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  if (!initWebPush() && webPushClient === webpush) {
    delivery.status = 'FAILED';
    delivery.lastError = 'VAPID keys are not configured';
    await delivery.save();
    return { ok: false, transient: false, reason: 'VAPID_NOT_CONFIGURED', delivery };
  }

  const pushSub = {
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime || null,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
  };

  try {
    const resp = await webPushClient.sendNotification(pushSub, JSON.stringify(payload), {
      TTL: 300,
      urgency: 'high',
    });

    const now = new Date();
    delivery.status = 'SENT';
    delivery.httpStatus = resp?.statusCode || 201;
    delivery.sentAt = now;
    delivery.lastError = null;
    await delivery.save();

    await PushSubscription.updateOne(
      { _id: subscription._id },
      {
        $set: { lastDeliveredAt: now, lastError: null, lastErrorAt: null, failureCount: 0 },
      }
    );

    return { ok: true, delivery };
  } catch (err) {
    const statusCode = err?.statusCode || null;
    const isGone = statusCode === 404 || statusCode === 410;
    const isPermanent4xx =
      statusCode && statusCode >= 400 && statusCode < 500 && statusCode !== 429 && statusCode !== 408;
    const errMsg = err?.body || err?.message || 'Push delivery failed';

    delivery.httpStatus = statusCode;
    delivery.lastError = String(errMsg).slice(0, 300);
    delivery.status = isGone ? 'EXPIRED_SUBSCRIPTION' : 'FAILED';
    await delivery.save();

    if (isGone) {
      // Remove/deactivate expired/gone subscriptions immediately (do NOT retry)
      await PushSubscription.updateOne(
        { _id: subscription._id },
        {
          $set: {
            isActive: false,
            lastErrorAt: new Date(),
            lastError: `HTTP ${statusCode}: subscription expired/gone`,
          },
          $inc: { failureCount: 1 },
        }
      );
      logger.info({ subscriptionId: String(subscription._id), statusCode }, 'Deactivated expired push subscription');
      return { ok: false, expired: true, transient: false, statusCode, delivery };
    }

    await PushSubscription.updateOne(
      { _id: subscription._id },
      {
        $set: { lastErrorAt: new Date(), lastError: String(errMsg).slice(0, 300) },
        $inc: { failureCount: 1 },
      }
    );

    return {
      ok: false,
      expired: false,
      transient: !isPermanent4xx,
      statusCode,
      error: errMsg,
      delivery,
    };
  }
}

export async function dispatchAdminNewOrderPush(
  orderPayload,
  { webPushClient = webpush, throwOnTransientFailure = true } = {}
) {
  const subs = await PushSubscription.find({ role: ROLES.ADMIN, isActive: true });
  if (subs.length === 0) {
    return { sent: 0, failed: 0, transientFailed: 0, total: 0 };
  }

  const { title, body } = formatAdminNewOrderNotification(orderPayload);
  let sent = 0;
  let failed = 0;
  let transientFailed = 0;

  for (const sub of subs) {
    const dedupeKey = `push:admin-order:${orderPayload.orderId}:sub:${sub._id}`;
    const alreadySent = await NotificationDelivery.findOne({ dedupeKey, status: 'SENT' }).select('_id').lean();
    if (alreadySent) {
      sent += 1;
      continue;
    }

    const actionToken = await createNotificationActionToken({
      orderId: orderPayload.orderId,
      adminId: sub.userId,
      subscriptionId: sub._id,
    });

    const payload = {
      type: NOTIFICATION_TYPES.ADMIN_NEW_ORDER,
      title,
      body,
      orderId: String(orderPayload.orderId),
      orderNumber: orderPayload.orderNumber,
      url: `/orders/${orderPayload.orderId}`,
      tag: `order-${orderPayload.orderId}`,
      requireInteraction: true,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-72.png',
      actions: [
        { action: 'ACCEPT', title: 'Accept' },
        { action: 'REJECT', title: 'Reject' },
      ],
      actionToken,
      apiBaseUrl: env.API_URL,
      timestamp: Date.now(),
    };

    const res = await sendPushToSubscription({
      subscription: sub,
      payload,
      type: NOTIFICATION_TYPES.ADMIN_NEW_ORDER,
      orderId: orderPayload.orderId,
      dedupeKey,
      webPushClient,
    });

    if (res.ok || res.skipped) sent += 1;
    else {
      failed += 1;
      if (res.transient) transientFailed += 1;
    }
  }

  if (throwOnTransientFailure && transientFailed > 0) {
    const err = new Error(
      `Admin push delivery had ${transientFailed} transient failure(s) for order ${orderPayload.orderNumber || orderPayload.orderId}`
    );
    err.code = 'PUSH_TRANSIENT_FAILURE';
    err.stats = { sent, failed, transientFailed, total: subs.length };
    throw err;
  }

  return { sent, failed, transientFailed, total: subs.length };
}

export async function dispatchStudentOrderStatusPush({
  orderId,
  userId,
  orderNumber,
  status,
  estimatedPrepMinutes = null,
  rejectionReason = '',
  webPushClient = webpush,
  throwOnTransientFailure = true,
}) {
  const subs = await PushSubscription.find({ userId, isActive: true });
  if (subs.length === 0) return { sent: 0, failed: 0, transientFailed: 0, total: 0 };

  let title = `Order ${orderNumber || ''} update`.trim();
  let body = `Your order status is now ${status}.`;

  if (status === 'ACCEPTED') {
    title = `Order ${orderNumber} accepted!`;
    body = `The kitchen accepted your order.${
      estimatedPrepMinutes ? ` Ready in ~${estimatedPrepMinutes} mins.` : ''
    }`;
  } else if (status === 'PREPARING') {
    title = `Preparing order ${orderNumber}`;
    body = `Your food is being cooked hot.${
      estimatedPrepMinutes ? ` ETA: ~${estimatedPrepMinutes} mins.` : ''
    }`;
  } else if (status === 'READY') {
    title = `Order ${orderNumber} is READY!`;
    body = 'Head down to the Night Canteen counter to pick up your food.';
  } else if (status === 'REJECTED') {
    title = `Order ${orderNumber} rejected`;
    body = `${rejectionReason || 'Unable to fulfill your order'}. A full refund has been initiated.`;
  } else if (status === 'COMPLETED') {
    title = `Order ${orderNumber} collected`;
    body = 'Enjoy your late-night meal!';
  }

  let sent = 0;
  let failed = 0;
  let transientFailed = 0;
  for (const sub of subs) {
    const payload = {
      type: NOTIFICATION_TYPES.STUDENT_ORDER_STATUS,
      title,
      body,
      orderId: String(orderId),
      orderNumber,
      url: `/orders/${orderId}`,
      tag: `student-order-${orderId}-${status}`,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-72.png',
      timestamp: Date.now(),
    };
    const res = await sendPushToSubscription({
      subscription: sub,
      payload,
      type: NOTIFICATION_TYPES.STUDENT_ORDER_STATUS,
      orderId,
      dedupeKey: `push:student-order:${orderId}:${status}:sub:${sub._id}`,
      webPushClient,
    });
    if (res.ok || res.skipped) sent += 1;
    else {
      failed += 1;
      if (res.transient) transientFailed += 1;
    }
  }

  if (throwOnTransientFailure && transientFailed > 0) {
    const err = new Error(
      `Student push delivery had ${transientFailed} transient failure(s) for order ${orderNumber || orderId}`
    );
    err.code = 'PUSH_TRANSIENT_FAILURE';
    err.stats = { sent, failed, transientFailed, total: subs.length };
    throw err;
  }

  return { sent, failed, transientFailed, total: subs.length };
}

/**
 * Redeem a single-use notification action token safely.
 * Enforces expiry, replay protection, subscription binding, and admin role.
 */
export async function consumeNotificationActionToken({ rawToken, action }) {
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();

  const record = await NotificationActionToken.findOne({ tokenHash });
  if (!record) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Action link is invalid or expired.' };
  }
  if (record.usedAt) {
    // Idempotent replay response if same action was already used
    return {
      ok: false,
      code: 'TOKEN_ALREADY_USED',
      message: `This notification action was already used (${record.usedAction}).`,
      orderId: String(record.orderId),
      usedAction: record.usedAction,
    };
  }
  if (record.expiresAt < now) {
    return {
      ok: false,
      code: 'TOKEN_EXPIRED',
      message: 'This notification action has expired. Open the order to respond.',
      orderId: String(record.orderId),
    };
  }
  if (!record.allowedActions.includes(action)) {
    return { ok: false, code: 'ACTION_NOT_ALLOWED', message: 'Action is not permitted.' };
  }

  // Verify bound subscription is still active
  const sub = await PushSubscription.findOne({
    _id: record.subscriptionId,
    userId: record.adminId,
    role: ROLES.ADMIN,
    isActive: true,
  });
  if (!sub) {
    return {
      ok: false,
      code: 'SUBSCRIPTION_INVALID',
      message: 'Device subscription is no longer active.',
    };
  }

  // Atomic single-use redemption
  const consumed = await NotificationActionToken.findOneAndUpdate(
    { _id: record._id, usedAt: null },
    { $set: { usedAt: now, usedAction: action } },
    { new: true }
  );
  if (!consumed) {
    return {
      ok: false,
      code: 'TOKEN_ALREADY_USED',
      message: 'This notification action was already processed.',
      orderId: String(record.orderId),
    };
  }

  const order = await Order.findById(consumed.orderId).select('status orderNumber');
  return {
    ok: true,
    orderId: consumed.orderId,
    orderNumber: order?.orderNumber,
    adminId: consumed.adminId,
    subscriptionId: consumed.subscriptionId,
  };
}
