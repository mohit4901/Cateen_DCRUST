import { Order, Payment, Refund } from '../models/index.js';
import { withTransaction } from '../config/db.js';
import {
  ORDER_STATUS,
  OUTBOX_EVENTS,
  PAYMENT_STATUS,
  REFUND_STATUS,
  SOCKET_EVENTS,
} from '../utils/constants.js';
import { assertOrderTransition, ORDER_TIMESTAMP_FIELD } from '../utils/orderStateMachine.js';
import { Errors } from '../utils/errors.js';
import { recordOutboxEvent } from './outboxService.js';
import { emitRealtime } from './eventBus.js';
import { logAudit } from './auditService.js';
import { serializeOrderForRealtime } from './orderFinalizer.js';
import { getOrCreateSettings } from './settingsService.js';

const STATUS_TO_SOCKET = {
  [ORDER_STATUS.ACCEPTED]: SOCKET_EVENTS.ORDER_ACCEPTED,
  [ORDER_STATUS.REJECTED]: SOCKET_EVENTS.ORDER_REJECTED,
  [ORDER_STATUS.PREPARING]: SOCKET_EVENTS.ORDER_PREPARING,
  [ORDER_STATUS.READY]: SOCKET_EVENTS.ORDER_READY,
  [ORDER_STATUS.COMPLETED]: SOCKET_EVENTS.ORDER_COMPLETED,
};

const STATUS_TO_OUTBOX = {
  [ORDER_STATUS.ACCEPTED]: OUTBOX_EVENTS.ORDER_ACCEPTED,
  [ORDER_STATUS.REJECTED]: OUTBOX_EVENTS.ORDER_REJECTED,
  [ORDER_STATUS.PREPARING]: OUTBOX_EVENTS.ORDER_PREPARING,
  [ORDER_STATUS.READY]: OUTBOX_EVENTS.ORDER_READY,
  [ORDER_STATUS.COMPLETED]: OUTBOX_EVENTS.ORDER_COMPLETED,
};

function computeDefaultPrepMinutes(order, settings) {
  const maxItemPrep = order.items.reduce(
    (max, item) => Math.max(max, item.prepTimeMinutes || 15),
    0
  );
  return maxItemPrep || settings?.defaultPrepTimeMinutes || 15;
}

/**
 * Perform an authorized, state-machine-validated order transition.
 * If transitioning to REJECTED on a captured payment, atomically creates a Refund
 * record and sets paymentStatus = REFUND_PENDING + writes REFUND_INITIATED outbox event.
 */
export async function transitionOrderStatus({
  orderId,
  toStatus,
  adminId,
  estimatedPrepMinutes = null,
  rejectionReason = '',
  source = 'API',
  ip = null,
}) {
  const settings = await getOrCreateSettings();
  let updatedOrder = null;
  let refundDoc = null;

  await withTransaction(async (session) => {
    const qOpts = session ? { session } : {};
    const order = await Order.findById(orderId, null, qOpts);
    if (!order) {
      throw Errors.notFound('Order not found');
    }

    assertOrderTransition(order.status, toStatus);

    const now = new Date();
    const setFields = {
      status: toStatus,
      processedByAdminId: adminId || order.processedByAdminId,
    };

    const tsField = ORDER_TIMESTAMP_FIELD[toStatus];
    if (tsField) setFields[tsField] = now;

    let note = `Status updated to ${toStatus}`;

    if (toStatus === ORDER_STATUS.ACCEPTED) {
      const prepMins =
        typeof estimatedPrepMinutes === 'number' && estimatedPrepMinutes > 0
          ? Math.min(Math.round(estimatedPrepMinutes), 180)
          : computeDefaultPrepMinutes(order, settings);
      setFields.estimatedPrepMinutes = prepMins;
      setFields.etaAt = new Date(now.getTime() + prepMins * 60 * 1000);
      note = `Order accepted. Estimated preparation time: ${prepMins} mins.`;
    } else if (toStatus === ORDER_STATUS.PREPARING) {
      const prepMins =
        typeof estimatedPrepMinutes === 'number' && estimatedPrepMinutes > 0
          ? Math.min(Math.round(estimatedPrepMinutes), 180)
          : order.estimatedPrepMinutes || computeDefaultPrepMinutes(order, settings);
      setFields.estimatedPrepMinutes = prepMins;
      setFields.etaAt = new Date(now.getTime() + prepMins * 60 * 1000);
      note = `Kitchen started preparing your order (~${prepMins} mins).`;
    } else if (toStatus === ORDER_STATUS.READY) {
      note = 'Your order is ready for collection!';
    } else if (toStatus === ORDER_STATUS.COMPLETED) {
      note = 'Order collected. Enjoy your late-night meal!';
    } else if (toStatus === ORDER_STATUS.REJECTED) {
      const cleanReason =
        String(rejectionReason || '').trim() || 'Item unavailable / canteen unable to fulfill';
      setFields.rejectionReason = cleanReason;
      setFields.paymentStatus = PAYMENT_STATUS.REFUND_PENDING;
      note = `Order rejected: ${cleanReason}. Full refund initiated.`;

      // Create separate Refund record atomically if payment was captured
      if (order.razorpayPaymentId) {
        const payment = await Payment.findOne({ orderId: order._id }, null, qOpts);
        if (payment) {
          payment.status = PAYMENT_STATUS.REFUND_PENDING;
          await payment.save(qOpts);

          const idempotencyKey = `refund:${order._id}:full`;
          refundDoc = await Refund.findOneAndUpdate(
            { orderId: order._id },
            {
              $setOnInsert: {
                orderId: order._id,
                paymentId: payment._id,
                userId: order.userId,
                razorpayPaymentId: order.razorpayPaymentId,
                amountPaise: order.amountPaise,
                amountRupees: order.totalAmount,
                reason: cleanReason,
                status: REFUND_STATUS.PENDING,
                initiatedByAdminId: adminId || null,
                idempotencyKey,
              },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true, ...qOpts }
          );

          await recordOutboxEvent(
            {
              eventType: OUTBOX_EVENTS.REFUND_INITIATED,
              aggregateType: 'Refund',
              aggregateId: refundDoc._id,
              dedupeKey: `refund:${refundDoc._id}:INIT`,
              payload: {
                refundId: String(refundDoc._id),
                orderId: String(order._id),
                orderNumber: order.orderNumber,
                razorpayPaymentId: order.razorpayPaymentId,
                amountPaise: order.amountPaise,
                reason: cleanReason,
              },
            },
            session
          );
        }
      }
    }

    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      {
        $set: setFields,
        $inc: { version: 1 },
        $push: {
          timeline: {
            status: toStatus,
            at: now,
            note,
            actorId: adminId || null,
            actorRole: 'ADMIN',
            source,
          },
        },
      },
      { new: true, ...qOpts }
    );

    if (!updated) {
      throw Errors.conflict('Order was updated concurrently. Please refresh and retry.');
    }

    const outboxType = STATUS_TO_OUTBOX[toStatus];
    if (outboxType) {
      await recordOutboxEvent(
        {
          eventType: outboxType,
          aggregateType: 'Order',
          aggregateId: updated._id,
          dedupeKey: `order:${updated._id}:${toStatus}`,
          payload: {
            orderId: String(updated._id),
            orderNumber: updated.orderNumber,
            userId: String(updated.userId),
            status: updated.status,
            estimatedPrepMinutes: updated.estimatedPrepMinutes,
            etaAt: updated.etaAt ? updated.etaAt.toISOString() : null,
            rejectionReason: updated.rejectionReason,
            totalAmount: updated.totalAmount,
          },
        },
        session
      );
    }

    updatedOrder = updated;
  });

  if (updatedOrder) {
    const socketEvent = STATUS_TO_SOCKET[toStatus];
    if (socketEvent) {
      emitRealtime(socketEvent, {
        order: serializeOrderForRealtime(updatedOrder),
      });
    }

    await logAudit({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: `ORDER_${toStatus}`,
      resourceType: 'Order',
      resourceId: updatedOrder._id,
      details: {
        orderNumber: updatedOrder.orderNumber,
        estimatedPrepMinutes: updatedOrder.estimatedPrepMinutes,
        rejectionReason: updatedOrder.rejectionReason,
        source,
      },
      ip,
    });
  }

  return { order: updatedOrder, refund: refundDoc };
}

export async function updateOrderEta({ orderId, estimatedPrepMinutes, adminId, ip = null }) {
  const mins = Math.min(Math.max(Math.round(Number(estimatedPrepMinutes)), 1), 180);
  const now = new Date();
  const etaAt = new Date(now.getTime() + mins * 60 * 1000);

  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      status: { $in: [ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING] },
    },
    {
      $set: { estimatedPrepMinutes: mins, etaAt },
      $inc: { version: 1 },
      $push: {
        timeline: {
          status: 'ETA_UPDATED',
          at: now,
          note: `Preparation ETA updated to ~${mins} mins.`,
          actorId: adminId || null,
          actorRole: 'ADMIN',
          source: 'API',
        },
      },
    },
    { new: true }
  );

  if (!order) {
    throw Errors.conflict('ETA can only be updated for accepted or preparing orders');
  }

  await recordOutboxEvent({
    eventType: OUTBOX_EVENTS.ORDER_ETA_UPDATED,
    aggregateType: 'Order',
    aggregateId: order._id,
    dedupeKey: `order:${order._id}:ETA:v${order.version}`,
    payload: {
      orderId: String(order._id),
      orderNumber: order.orderNumber,
      userId: String(order.userId),
      estimatedPrepMinutes: mins,
      etaAt: etaAt.toISOString(),
    },
  });

  emitRealtime(SOCKET_EVENTS.ORDER_ETA_UPDATED, {
    order: serializeOrderForRealtime(order),
  });

  await logAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: 'ORDER_ETA_UPDATED',
    resourceType: 'Order',
    resourceId: order._id,
    details: { orderNumber: order.orderNumber, estimatedPrepMinutes: mins },
    ip,
  });

  return order;
}
