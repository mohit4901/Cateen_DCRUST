import Razorpay from 'razorpay';
import { env } from './env.js';

let instance = null;

export function getRazorpayClient() {
  if (!env.razorpayConfigured) return null;
  if (!instance) {
    instance = new Razorpay({
      key_id: env.RAZORPAY_KEY_ID,
      key_secret: env.RAZORPAY_KEY_SECRET,
    });
  }
  return instance;
}

export function isRazorpayConfigured() {
  return env.razorpayConfigured;
}
