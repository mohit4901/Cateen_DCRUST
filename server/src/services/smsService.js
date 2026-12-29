import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';

/**
 * SMS / OTP Provider Abstraction.
 * Never fakes OTP delivery when no real SMS provider is configured.
 */
export function isSmsOtpConfigured() {
  return env.smsConfigured;
}

export async function sendOtpSms({ mobile, otp }) {
  if (!env.smsConfigured) {
    throw Errors.serviceUnavailable(
      'SMS OTP provider is not configured. Please use mobile + password login.',
      'SMS_NOT_CONFIGURED'
    );
  }
  // Real provider integration hook (MSG91 / Twilio / Fast2SMS) goes here
  throw Errors.serviceUnavailable(
    `SMS provider "${env.SMS_PROVIDER}" adapter is not yet wired to live credentials for ${mobile} (${otp.length}-digit OTP).`,
    'SMS_PROVIDER_NOT_IMPLEMENTED'
  );
}
