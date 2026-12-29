import { Order, Payment, OrderCounter, MenuItem } from '../models/index.js';
import { withTransaction } from '../config/db.js';
import {
  AVAILABILITY,
  ORDER_STATUS,
  OUTBOX_EVENTS,
  PAYMENT_STATUS,
  SOCKET_EVENTS,
} from '../utils/constants.js';
import { formatOrderNumber } from '../utils/serviceDate.js';
import { recordOutboxEvent } from './outboxService.js';
import { emitRealtime } from './eventBus.js';
import { logger } from '../config/logger.js';

/**
 * Allocate the next night-session order sequence atomically.
 * Reset per serviceDate (not midnight).
 */
async function nextOrderSequence(canteenId, serviceDate, session) {
  const opts = { new: true, upsert: true, setDefaultsOnInsert: true };
  if (session) opts.session = session;
  const counter = await OrderCounter.findOneAndUpdate(
    { canteenId, serviceDate },
    { $inc: { seq: 1 } },
    opts
  );
  return counter.seq;
}

/**
 * Idempotently finalize a captured Razorpay payment.
 * Safe under concurrent frontend verify + duplicate Razorpay webhooks + reconciliation jobs.
 *
 * - Never allocates an order number twice.
 * - Never transitions an already accepted/preparing/ready/completed/rejected order back.
 * - Checks if any item became SOLD_OUT/PAUSED during in-flight payment and flags it
 *   so the admin sees an explicit availability conflict (never silently hidden).
 * - Persists ORDER_PAID outbox event inside the same transaction.
 */
export async function finalizeCapturedPayment({
  razorpayOrderId,
  razorpayPaymentId,
  amountPaise,
  currency = 'INR',
  method = null,
  signatureVerified = false,
  webhookVerified = false,
  rawSummary = null,
  source = 'API',
}) {
  let finalizedOrder = null;
  let newlyPaid = false;

  await withTransaction(async (session) => {
    const qOpts = session ? { session } : {};
    const order = await Order.findOne({ razorpayOrderId }, null, qOpts);
    if (!order) {
      logger.warn({ razorpayOrderId, razorpayPaymentId }, 'Captured payment for unknown order');
      return;
    }

    // Strict amount & currency sanity check (must match server-computed order total)
    if (typeof amountPaise === 'number' && amountPaise !== order.amountPaise) {
      logger.error(
        {
          orderId: String(order._id),
          expectedPaise: order.amountPaise,
          receivedPaise: amountPaise,
        },
        'Payment amount mismatch — refusing to finalize order'
      );
      throw new Error('Payment amount mismatch');
    }
    if (currency && order.currency && currency !== order.currency) {
      throw new Error(`Payment currency mismatch (expected ${order.currency}, got ${currency})`);
    }

    // Upsert/update payment record idempotently
    const now = new Date();
    const paymentUpdate = {
      $set: {
        razorpayPaymentId,
        status: PAYMENT_STATUS.CAPTURED,
        capturedAt: now,
        ...(method ? { method } : {}),
        ...(rawSummary ? { rawSummary } : {}),
      },
    };
    if (signatureVerified) paymentUpdate.$set.signatureVerified = true;
    if (webhookVerified) paymentUpdate.$set.webhookVerified = true;

    await Payment.findOneAndUpdate(
      { razorpayOrderId },
      paymentUpdate,
      { new: true, ...qOpts }
    );

    // If order is already past PAYMENT_PENDING, do NOT re-allocate order number or duplicate event
    if (order.status !== ORDER_STATUS.PAYMENT_PENDING) {
      if (!order.razorpayPaymentId && razorpayPaymentId) {
        order.razorpayPaymentId = razorpayPaymentId;
        await order.save(qOpts);
      }
      finalizedOrder = order;
      return;
    }

    // Detect if any ordered item was marked SOLD_OUT/PAUSED while payment was in flight
    const itemIds = order.items.map((i) => i.menuItemId);
    const currentItems = await MenuItem.find({ _id: { $in: itemIds } }, null, qOpts);
    const itemMap = new Map(currentItems.map((it) => [String(it._id), it]));
    const conflictItems = [];
    for (const line of order.items) {
      const live = itemMap.get(String(line.menuItemId));
      if (!live || live.isArchived || live.availability !== AVAILABILITY.AVAILABLE) {
        conflictItems.push(line.name);
      }
    }

    // Allocate unique session order number atomically
    const seq =
      order.orderSequence ||
      (await nextOrderSequence(order.canteenId, order.serviceDate, session));
    const orderNumber = formatOrderNumber(seq);

    // Atomic conditional update ensures only ONE concurrent caller wins the transition
    const updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, status: ORDER_STATUS.PAYMENT_PENDING },
      {
        $set: {
          orderSequence: seq,
          orderNumber,
          razorpayPaymentId,
          paymentStatus: PAYMENT_STATUS.CAPTURED,
          status: ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
          paidAt: now,
          availabilityConflictOnCapture: conflictItems.length > 0,
          availabilityConflictItems: conflictItems,
        },
        $inc: { version: 1 },
        $push: {
          timeline: {
            status: ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
            at: now,
            note:
              conflictItems.length > 0
                ? `Payment captured. Note: ${conflictItems.join(', ')} became unavailable while payment was in progress.`
                : 'Payment captured. Awaiting canteen acceptance.',
            actorRole: 'SYSTEM',
            source,
          },
        },
      },
      { new: true, ...qOpts }
    );

    if (!updatedOrder) {
      // Another concurrent caller finalized it just now
      finalizedOrder = await Order.findById(order._id, null, qOpts);
      return;
    }

    // Increment popularity counters (best-effort inside tx)
    await Promise.all(
      updatedOrder.items.map((line) =>
        MenuItem.updateOne(
          { _id: line.menuItemId },
          { $inc: { orderCount: line.quantity } },
          qOpts
        )
      )
    );

    // Durable outbox event triggers admin Web Push + student confirmation push
    await recordOutboxEvent(
      {
        eventType: OUTBOX_EVENTS.ORDER_PAID,
        aggregateType: 'Order',
        aggregateId: updatedOrder._id,
        dedupeKey: `order:${updatedOrder._id}:PAID`,
        payload: {
          orderId: String(updatedOrder._id),
          orderNumber: updatedOrder.orderNumber,
          serviceDate: updatedOrder.serviceDate,
          userId: String(updatedOrder.userId),
          customerName: updatedOrder.customerSnapshot.fullName,
          hostelName: updatedOrder.customerSnapshot.hostelName,
          roomNumber: updatedOrder.customerSnapshot.roomNumber,
          items: updatedOrder.items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          })),
          totalAmount: updatedOrder.totalAmount,
          availabilityConflictOnCapture: updatedOrder.availabilityConflictOnCapture,
          availabilityConflictItems: updatedOrder.availabilityConflictItems,
        },
      },
      session
    );

    finalizedOrder = updatedOrder;
    newlyPaid = true;
  });

  if (newlyPaid && finalizedOrder) {
    emitRealtime(SOCKET_EVENTS.ORDER_PAID, {
      order: serializeOrderForRealtime(finalizedOrder),
    });
  }

  return { order: finalizedOrder, newlyPaid };
}

export async function markPaymentFailed({
  razorpayOrderId,
  razorpayPaymentId = null,
  failureCode = null,
  failureDescription = null,
  source = 'WEBHOOK',
}) {
  const now = new Date();
  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) return null;

  // Never downgrade an already captured or refunded payment
  if (
    [PAYMENT_STATUS.CAPTURED, PAYMENT_STATUS.REFUND_PENDING, PAYMENT_STATUS.REFUNDED].includes(
      payment.status
    )
  ) {
    return payment;
  }

  payment.status = PAYMENT_STATUS.FAILED;
  payment.failedAt = now;
  if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;
  if (failureCode) payment.failureCode = failureCode;
  if (failureDescription) payment.failureDescription = failureDescription;
  await payment.save();

  await Order.updateOne(
    {
      razorpayOrderId,
      status: ORDER_STATUS.PAYMENT_PENDING,
      paymentStatus: PAYMENT_STATUS.PENDING,
    },
    {
      $set: { paymentStatus: PAYMENT_STATUS.FAILED },
      $push: {
        timeline: {
          status: 'PAYMENT_FAILED',
          at: now,
          note: failureDescription || 'Payment failed',
          actorRole: 'SYSTEM',
          source,
        },
      },
    }
  );

  return payment;
}

export function serializeOrderForRealtime(order) {
  return {
    _id: String(order._id),
    orderNumber: order.orderNumber,
    orderSequence: order.orderSequence,
    serviceDate: order.serviceDate,
    userId: String(order.userId),
    customerSnapshot: order.customerSnapshot,
    items: order.items,
    subtotal: order.subtotal,
    packagingFee: order.packagingFee,
    deliveryFee: order.deliveryFee,
    totalAmount: order.totalAmount,
    notes: order.notes,
    paymentStatus: order.paymentStatus,
    status: order.status,
    estimatedPrepMinutes: order.estimatedPrepMinutes,
    etaAt: order.etaAt ? new Date(order.etaAt).toISOString() : null,
    rejectionReason: order.rejectionReason,
    availabilityConflictOnCapture: order.availabilityConflictOnCapture,
    availabilityConflictItems: order.availabilityConflictItems,
    paidAt: order.paidAt,
    acceptedAt: order.acceptedAt,
    preparingAt: order.preparingAt,
    readyAt: order.readyAt,
    completedAt: order.completedAt,
    rejectedAt: order.rejectedAt,
    timeline: order.timeline,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    version: order.version,
  };
}
