import { OutboxEvent, Order } from '../models/index.js';
import { ORDER_STATUS, OUTBOX_EVENTS, PAYMENT_STATUS } from '../utils/constants.js';
import {
  dispatchAdminNewOrderPush,
  dispatchStudentOrderStatusPush,
} from '../services/pushService.js';
import { processRefund } from '../services/refundService.js';
import { getRecommendations } from '../services/aiService.js';
import { getRazorpayClient } from '../config/razorpay.js';
import { finalizeCapturedPayment } from '../services/orderFinalizer.js';
import { logger } from '../config/logger.js';

/**
 * Shared idempotent job processors used by BullMQ workers.
 */
export async function handleOutboxEvent(
  outboxDoc,
  { queues = null, webPushClient = undefined } = {}
) {
  const { eventType, payload } = outboxDoc;

  if (eventType === OUTBOX_EVENTS.ORDER_PAID) {
    if (queues?.notifications) {
      await queues.notifications.add(
        'admin-order-push',
        payload,
        { jobId: `admin-push-${payload.orderId}` }
      );
    } else {
      await dispatchAdminNewOrderPush(payload, webPushClient ? { webPushClient } : undefined);
    }
    return;
  }

  if (
    [
      OUTBOX_EVENTS.ORDER_ACCEPTED,
      OUTBOX_EVENTS.ORDER_REJECTED,
      OUTBOX_EVENTS.ORDER_PREPARING,
      OUTBOX_EVENTS.ORDER_READY,
      OUTBOX_EVENTS.ORDER_COMPLETED,
    ].includes(eventType)
  ) {
    if (queues?.notifications) {
      await queues.notifications.add(
        'student-status-push',
        payload,
        { jobId: `student-push-${payload.orderId}-${payload.status}` }
      );
    } else {
      await dispatchStudentOrderStatusPush(
        webPushClient ? { ...payload, webPushClient } : payload
      );
    }
    return;
  }

  if (eventType === OUTBOX_EVENTS.REFUND_INITIATED) {
    if (queues?.refunds) {
      await queues.refunds.add(
        'process-refund',
        { refundId: payload.refundId },
        { jobId: `refund-${payload.refundId}` }
      );
    } else {
      await processRefund(payload.refundId);
    }
    return;
  }
}

const MAX_OUTBOX_ATTEMPTS = 8;
const STALE_PROCESSING_MS = 2 * 60 * 1000;

/**
 * Recover outbox events stranded in PROCESSING after a worker crash/restart.
 */
export async function recoverStaleOutboxEvents() {
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS);
  const res = await OutboxEvent.updateMany(
    { status: 'PROCESSING', updatedAt: { $lte: staleBefore } },
    { $set: { status: 'PENDING', nextAttemptAt: new Date() } }
  );
  return res.modifiedCount || 0;
}

/**
 * Poll pending OutboxEvent documents atomically and publish them to BullMQ
 * (or process directly when Redis is not configured in local dev).
 * Bounded exponential backoff + jitter ensures temporary push/refund errors retry safely
 * without duplicate order processing.
 */
export async function drainPendingOutbox({
  batchSize = 25,
  queues = null,
  webPushClient = undefined,
} = {}) {
  await recoverStaleOutboxEvents();
  let processed = 0;
  for (let i = 0; i < batchSize; i += 1) {
    const now = new Date();
    const evt = await OutboxEvent.findOneAndUpdate(
      {
        status: 'PENDING',
        nextAttemptAt: { $lte: now },
      },
      {
        $set: { status: 'PROCESSING' },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, new: true }
    );
    if (!evt) break;

    try {
      await handleOutboxEvent(evt, { queues, webPushClient });
      evt.status = 'PUBLISHED';
      evt.publishedAt = new Date();
      evt.lastError = null;
      await evt.save();
      processed += 1;
    } catch (err) {
      const baseDelay = Math.min(2000 * 2 ** Math.min(evt.attempts, 6), 5 * 60 * 1000);
      const jitter = Math.floor(Math.random() * 500);
      evt.status = evt.attempts >= MAX_OUTBOX_ATTEMPTS ? 'FAILED' : 'PENDING';
      evt.nextAttemptAt = new Date(Date.now() + baseDelay + jitter);
      evt.lastError = err.message;
      await evt.save();
      logger.warn(
        {
          outboxId: String(evt._id),
          eventType: evt.eventType,
          attempt: evt.attempts,
          status: evt.status,
          err: err.message,
        },
        'Outbox event publish failed; scheduled bounded retry'
      );
    }
  }
  return processed;
}

/**
 * Cancel abandoned PAYMENT_PENDING checkouts whose expiry has passed.
 * Before cancelling, check Razorpay API if configured so delayed captures are never lost!
 */
export async function cleanupExpiredCheckouts() {
  const now = new Date();
  const expired = await Order.find({
    status: ORDER_STATUS.PAYMENT_PENDING,
    checkoutExpiresAt: { $lt: now },
  }).limit(50);

  const rzp = getRazorpayClient();
  let cancelled = 0;
  let recovered = 0;

  for (const order of expired) {
    if (rzp && order.razorpayOrderId) {
      try {
        const payments = await rzp.orders.fetchPayments(order.razorpayOrderId);
        const captured = (payments?.items || []).find((p) => p.status === 'captured');
        if (captured) {
          await finalizeCapturedPayment({
            razorpayOrderId: order.razorpayOrderId,
            razorpayPaymentId: captured.id,
            amountPaise: captured.amount,
            method: captured.method,
            webhookVerified: true,
            source: 'WORKER_RECONCILE',
          });
          recovered += 1;
          continue;
        }
      } catch (err) {
        logger.warn({ orderId: String(order._id), err: err.message }, 'Expired checkout reconcile failed; will retry');
        continue;
      }
    }

    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.PAYMENT_PENDING },
      {
        $set: {
          status: ORDER_STATUS.CANCELLED,
          paymentStatus: PAYMENT_STATUS.FAILED,
          cancelledAt: now,
        },
        $push: {
          timeline: {
            status: ORDER_STATUS.CANCELLED,
            at: now,
            note: 'Checkout expired before payment completion.',
            actorRole: 'SYSTEM',
            source: 'WORKER',
          },
        },
      }
    );
    cancelled += 1;
  }

  return { cancelled, recovered };
}

export async function warmRecommendationCache() {
  return getRecommendations({ userId: null });
}
