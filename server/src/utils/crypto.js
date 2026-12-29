import crypto from 'crypto';
import { env } from '../config/env.js';

export function hmacSha256Hex(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify Razorpay Checkout payment signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secret = env.RAZORPAY_KEY_SECRET,
}) {
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }
  const expected = hmacSha256Hex(`${razorpayOrderId}|${razorpayPaymentId}`, secret);
  return timingSafeEqualHex(expected, razorpaySignature);
}

/**
 * Verify Razorpay webhook signature against RAW request body buffer/string.
 */
export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  secret = env.RAZORPAY_WEBHOOK_SECRET,
}) {
  if (!secret || !rawBody || !signature) {
    return false;
  }
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return timingSafeEqualHex(expected, signature);
}

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

export function signActionNonce(nonce, secret = env.ACTION_TOKEN_SECRET) {
  return hmacSha256Hex(nonce, secret);
}
