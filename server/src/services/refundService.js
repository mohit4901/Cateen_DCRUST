import { Refund, Order, Payment } from '../models/index.js';
import { getRazorpayClient } from '../config/razorpay.js';
import { PAYMENT_STATUS, REFUND_STATUS } from '../utils/constants.js';
import { logger } from '../config/logger.js';

/**
 * Execute a pending Razorpay refund idempotently.
 * Called by the BullMQ refund worker (never blocks rejection API response).
 */
export async function processRefund(refundId) {
  const refund = await Refund.findById(refundId);
  if (!refund) return { skipped: true, reason: 'REFUND_NOT_FOUND' };
  if (refund.status === REFUND_STATUS.PROCESSED) {
    return { skipped: true, reason: 'ALREADY_PROCESSED', refund };
  }

  const rzp = getRazorpayClient();
  if (!rzp) {
    refund.status = REFUND_STATUS.FAILED;
    refund.lastError = 'Razorpay credentials not configured';
    refund.attempts += 1;
    await refund.save();
    return { ok: false, reason: 'RAZORPAY_NOT_CONFIGURED', refund };
  }

  refund.status = REFUND_STATUS.PROCESSING;
  refund.attempts += 1;
  await refund.save();

  try {
    const rzpRefund = await rzp.payments.refund(refund.razorpayPaymentId, {
      amount: refund.amountPaise,
      notes: {
        orderId: String(refund.orderId),
        refundId: String(refund._id),
        reason: refund.reason,
        idempotencyKey: refund.idempotencyKey,
      },
    });

    const now = new Date();
    refund.razorpayRefundId = rzpRefund.id;
    refund.status =
      rzpRefund.status === 'processed' ? REFUND_STATUS.PROCESSED : REFUND_STATUS.PROCESSING;
    refund.processedAt = now;
    refund.lastError = null;
    await refund.save();

    if (refund.status === REFUND_STATUS.PROCESSED) {
      await Payment.updateOne(
        { _id: refund.paymentId },
        { $set: { status: PAYMENT_STATUS.REFUNDED } }
      );
      await Order.updateOne(
        { _id: refund.orderId },
        {
          $set: { paymentStatus: PAYMENT_STATUS.REFUNDED },
          $push: {
            timeline: {
              status: 'REFUNDED',
              at: now,
              note: `Full refund of ₹${refund.amountRupees} processed (Ref: ${rzpRefund.id}).`,
              actorRole: 'SYSTEM',
              source: 'WORKER',
            },
          },
        }
      );
    }

    return { ok: true, refund };
  } catch (err) {
    refund.status = REFUND_STATUS.FAILED;
    refund.lastError = err?.error?.description || err?.message || 'Refund failed';
    await refund.save();
    logger.error({ err: refund.lastError, refundId: String(refund._id) }, 'Razorpay refund failed');
    throw err;
  }
}

export async function markRefundProcessedFromWebhook({
  razorpayRefundId,
  razorpayPaymentId,
}) {
  const refund = await Refund.findOne({
    $or: [
      ...(razorpayRefundId ? [{ razorpayRefundId }] : []),
      ...(razorpayPaymentId ? [{ razorpayPaymentId }] : []),
    ],
  });
  if (!refund) return null;
  if (refund.status === REFUND_STATUS.PROCESSED) return refund;

  const now = new Date();
  refund.razorpayRefundId = razorpayRefundId || refund.razorpayRefundId;
  refund.status = REFUND_STATUS.PROCESSED;
  refund.processedAt = now;
  refund.lastError = null;
  await refund.save();

  await Payment.updateOne(
    { _id: refund.paymentId },
    { $set: { status: PAYMENT_STATUS.REFUNDED } }
  );
  await Order.updateOne(
    { _id: refund.orderId },
    {
      $set: { paymentStatus: PAYMENT_STATUS.REFUNDED },
      $push: {
        timeline: {
          status: 'REFUNDED',
          at: now,
          note: `Full refund of ₹${refund.amountRupees} completed.`,
          actorRole: 'SYSTEM',
          source: 'WEBHOOK',
        },
      },
    }
  );

  return refund;
}
