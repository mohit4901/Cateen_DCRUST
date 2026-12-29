import { Router } from 'express';
import { z } from 'zod';
import { Order, Payment, WebhookEvent } from '../../models/index.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Errors } from '../../utils/errors.js';
import { env } from '../../config/env.js';
import { getRazorpayClient } from '../../config/razorpay.js';
import {
  sha256Hex,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../../utils/crypto.js';
import { finalizeCapturedPayment, markPaymentFailed } from '../../services/orderFinalizer.js';
import { markRefundProcessedFromWebhook } from '../../services/refundService.js';
import { ROLES } from '../../utils/constants.js';
import { logger } from '../../config/logger.js';

const router = Router();

const STALE_WEBHOOK_MS = 2 * 60 * 1000;

const verifySchema = z.object({
  orderId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  razorpay_order_id: z.string().min(4),
  razorpay_payment_id: z.string().min(4),
  razorpay_signature: z.string().min(10),
});

router.get('/config', (_req, res) => {
  res.json({
    configured: env.razorpayConfigured,
    keyId: env.razorpayConfigured ? env.RAZORPAY_KEY_ID : null,
    currency: 'INR',
    mode: env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') ? 'live' : 'test',
  });
});

/**
 * Verify Razorpay Checkout signature on the backend (STRICT FAIL-CLOSED).
 * - Verifies HMAC-SHA256 signature.
 * - Requires live Razorpay API verification of payment status, order_id, amount & currency.
 * - Never marks a payment captured if Razorpay API lookup fails or is unconfigured.
 */
router.post(
  '/verify',
  authenticate,
  validate(verifySchema),
  asyncHandler(async (req, res) => {
    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    const order = await Order.findById(orderId);
    if (!order) throw Errors.notFound('Order not found');
    if (String(order.userId) !== String(req.user._id) && req.user.role !== ROLES.ADMIN) {
      throw Errors.forbidden('Not authorized for this order');
    }
    if (order.razorpayOrderId !== razorpay_order_id) {
      throw Errors.badRequest('Razorpay order ID mismatch', 'ORDER_ID_MISMATCH');
    }

    const sigValid = verifyRazorpayPaymentSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });
    if (!sigValid) {
      throw Errors.badRequest('Invalid payment signature', 'INVALID_SIGNATURE');
    }

    // Fail closed if Razorpay client is unavailable — never assume captured
    const rzp = getRazorpayClient();
    if (!rzp) {
      throw Errors.serviceUnavailable(
        'Payment gateway verification is unavailable right now. Please retry shortly.',
        'RAZORPAY_NOT_CONFIGURED'
      );
    }

    let fetched;
    try {
      fetched = await rzp.payments.fetch(razorpay_payment_id);
    } catch (err) {
      logger.error(
        { err: err.message, razorpay_payment_id, orderId: String(order._id) },
        'Razorpay payment fetch failed — failing closed (NOT marking captured)'
      );
      await Payment.updateOne(
        { razorpayOrderId: razorpay_order_id },
        {
          $set: {
            razorpayPaymentId: razorpay_payment_id,
            signatureVerified: true,
          },
        }
      );
      return res.status(503).json({
        verified: true,
        captured: false,
        error: {
          code: 'PAYMENT_VERIFICATION_UNAVAILABLE',
          message:
            'Signature verified, but live payment status could not be confirmed with Razorpay yet. We will confirm automatically via webhook.',
        },
        order,
      });
    }

    // Cross-verify server-side order linkage, amount & currency
    if (fetched.order_id && fetched.order_id !== order.razorpayOrderId) {
      throw Errors.badRequest('Payment does not belong to this Razorpay order', 'ORDER_ID_MISMATCH');
    }
    if (fetched.amount !== order.amountPaise) {
      logger.error(
        {
          orderId: String(order._id),
          expectedPaise: order.amountPaise,
          receivedPaise: fetched.amount,
        },
        'Razorpay fetched amount mismatch'
      );
      throw Errors.badRequest('Payment amount mismatch', 'AMOUNT_MISMATCH');
    }
    if (fetched.currency && fetched.currency !== order.currency) {
      throw Errors.badRequest('Payment currency mismatch', 'CURRENCY_MISMATCH');
    }

    const rawSummary = {
      id: fetched.id,
      status: fetched.status,
      method: fetched.method || null,
      captured: Boolean(fetched.captured),
      amount: fetched.amount,
      currency: fetched.currency || order.currency,
    };

    if (fetched.status !== 'captured') {
      // Never mark an authorized/created/failed payment as a completed paid order
      await Payment.updateOne(
        { razorpayOrderId: razorpay_order_id },
        {
          $set: {
            razorpayPaymentId: razorpay_payment_id,
            signatureVerified: true,
            ...(fetched.method ? { method: fetched.method } : {}),
            rawSummary,
          },
        }
      );
      return res.status(202).json({
        verified: true,
        captured: false,
        status: fetched.status,
        message: 'Payment is authorized and awaiting capture confirmation.',
        order,
      });
    }

    const { order: finalized } = await finalizeCapturedPayment({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      amountPaise: fetched.amount,
      currency: fetched.currency || order.currency,
      method: fetched.method || null,
      signatureVerified: true,
      rawSummary,
      source: 'API_VERIFY',
    });

    return res.json({
      verified: true,
      captured: true,
      order: finalized,
    });
  })
);

/**
 * Razorpay Webhook endpoint.
 * - Verifies HMAC-SHA256 against RAW request body buffer (`req.rawBody`).
 * - Uses deterministic SHA-256(rawBody) fallback if `x-razorpay-event-id` is missing.
 * - Already PROCESSED/IGNORED duplicates return 200 `{ duplicate: true }`.
 * - Previously FAILED (or stale RECEIVED > 2m) events are safely re-claimed and retried!
 */
router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody;
    const signatureValid = verifyRazorpayWebhookSignature({ rawBody, signature });

    if (!signatureValid) {
      logger.warn('Rejected Razorpay webhook with invalid signature');
      return res
        .status(400)
        .json({ error: { code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Invalid signature' } });
    }

    const eventId =
      req.headers['x-razorpay-event-id'] ||
      `body:${sha256Hex(Buffer.isBuffer(rawBody) ? rawBody : String(rawBody || ''))}`;

    const eventType = req.body?.event || 'unknown';
    const paymentEntity = req.body?.payload?.payment?.entity || null;
    const orderEntity = req.body?.payload?.order?.entity || null;
    const refundEntity = req.body?.payload?.refund?.entity || null;

    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null;
    const razorpayPaymentId = paymentEntity?.id || refundEntity?.payment_id || null;
    const now = new Date();

    // Acquire idempotency lock in WebhookEvent
    let webhookDoc = null;
    try {
      webhookDoc = await WebhookEvent.create({
        provider: 'razorpay',
        eventId: String(eventId),
        eventType,
        razorpayOrderId,
        razorpayPaymentId,
        signatureValid: true,
        status: 'RECEIVED',
        attempts: 1,
        lastAttemptAt: now,
        payload: {
          event: eventType,
          orderId: razorpayOrderId,
          paymentId: razorpayPaymentId,
          refundId: refundEntity?.id || null,
        },
      });
    } catch (err) {
      if (err.code !== 11000) throw err;

      const existing = await WebhookEvent.findOne({
        provider: 'razorpay',
        eventId: String(eventId),
      });
      if (!existing) {
        return res.status(503).json({ error: { code: 'WEBHOOK_LOCK_ERROR', message: 'Retry webhook' } });
      }

      if (existing.status === 'PROCESSED' || existing.status === 'IGNORED') {
        return res.status(200).json({ ok: true, duplicate: true, status: existing.status });
      }

      // Retry FAILED webhooks or stale RECEIVED locks left behind by a crashed worker/API process
      const staleBefore = new Date(Date.now() - STALE_WEBHOOK_MS);
      webhookDoc = await WebhookEvent.findOneAndUpdate(
        {
          _id: existing._id,
          $or: [
            { status: 'FAILED' },
            { status: 'RECEIVED', lastAttemptAt: { $lte: staleBefore } },
          ],
        },
        {
          $set: { status: 'RECEIVED', lastAttemptAt: now, error: null },
          $inc: { attempts: 1 },
        },
        { new: true }
      );

      if (!webhookDoc) {
        // Actively being processed by another concurrent delivery
        return res.status(202).json({ ok: true, processing: true });
      }
    }

    try {
      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const isCaptured =
          eventType === 'payment.captured'
            ? paymentEntity?.status === 'captured'
            : paymentEntity?.status === 'captured' ||
              (orderEntity?.status === 'paid' && Boolean(razorpayPaymentId));

        if (razorpayOrderId && razorpayPaymentId && isCaptured) {
          const amountPaise =
            typeof paymentEntity?.amount === 'number'
              ? paymentEntity.amount
              : typeof orderEntity?.amount_paid === 'number'
              ? orderEntity.amount_paid
              : undefined;

          await finalizeCapturedPayment({
            razorpayOrderId,
            razorpayPaymentId,
            amountPaise,
            currency: paymentEntity?.currency || orderEntity?.currency || 'INR',
            method: paymentEntity?.method || null,
            webhookVerified: true,
            rawSummary: {
              event: eventType,
              paymentId: razorpayPaymentId,
              status: paymentEntity?.status || orderEntity?.status,
              amount: amountPaise,
            },
            source: 'WEBHOOK',
          });
          webhookDoc.status = 'PROCESSED';
        } else {
          webhookDoc.status = 'IGNORED';
        }
      } else if (eventType === 'payment.failed') {
        if (razorpayOrderId) {
          await markPaymentFailed({
            razorpayOrderId,
            razorpayPaymentId,
            failureCode: paymentEntity?.error_code || null,
            failureDescription: paymentEntity?.error_description || 'Payment failed',
            source: 'WEBHOOK',
          });
        }
        webhookDoc.status = 'PROCESSED';
      } else if (eventType === 'refund.processed') {
        await markRefundProcessedFromWebhook({
          razorpayRefundId: refundEntity?.id || null,
          razorpayPaymentId: refundEntity?.payment_id || null,
        });
        webhookDoc.status = 'PROCESSED';
      } else {
        webhookDoc.status = 'IGNORED';
      }

      webhookDoc.processedAt = new Date();
      webhookDoc.error = null;
      await webhookDoc.save();
      return res.status(200).json({ ok: true, status: webhookDoc.status, attempt: webhookDoc.attempts });
    } catch (err) {
      webhookDoc.status = 'FAILED';
      webhookDoc.error = err.message;
      await webhookDoc.save();
      logger.error({ err: err.message, eventId, eventType, attempt: webhookDoc.attempts }, 'Webhook processing failed');
      return res
        .status(500)
        .json({ error: { code: 'WEBHOOK_PROCESSING_ERROR', message: err.message } });
    }
  })
);

// Admin: manually reconcile a payment against Razorpay API
router.post(
  '/reconcile/:orderId',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);
    if (!order) throw Errors.notFound('Order not found');
    if (!order.razorpayOrderId) throw Errors.badRequest('Order has no Razorpay order reference');

    const rzp = getRazorpayClient();
    if (!rzp) {
      throw Errors.serviceUnavailable('Razorpay credentials are not configured');
    }

    const rzpPayments = await rzp.orders.fetchPayments(order.razorpayOrderId);
    const captured = (rzpPayments?.items || []).find((p) => p.status === 'captured');

    if (captured) {
      const { order: finalized, newlyPaid } = await finalizeCapturedPayment({
        razorpayOrderId: order.razorpayOrderId,
        razorpayPaymentId: captured.id,
        amountPaise: captured.amount,
        currency: captured.currency || order.currency,
        method: captured.method,
        webhookVerified: true,
        source: 'RECONCILE',
      });
      return res.json({ reconciled: true, captured: true, newlyPaid, order: finalized });
    }

    return res.json({
      reconciled: true,
      captured: false,
      paymentsFound: rzpPayments?.items?.length || 0,
      order,
    });
  })
);

export default router;
