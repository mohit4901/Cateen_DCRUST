import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';
import { AUTH_COOKIE_NAME } from './auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Origin verification for state-changing requests authenticated via cookies.
 * Bearer-token requests and signed Razorpay webhooks are exempt.
 */
export function csrfOriginCheck(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.originalUrl.startsWith('/api/payments/webhook')) return next();
  if (req.originalUrl.startsWith('/api/notifications/action')) return next();

  const hasCookieAuth = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);
  const hasBearerAuth = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasCookieAuth || hasBearerAuth) return next();

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (!origin && !referer) {
    // Allow non-browser clients in dev/test; enforce in production
    return env.isProd
      ? next(Errors.forbidden('Missing request origin header', 'CSRF_BLOCKED'))
      : next();
  }

  let requestOrigin = origin;
  if (!requestOrigin && referer) {
    try {
      requestOrigin = new URL(referer).origin;
    } catch {
      return next(Errors.forbidden('Invalid referer header', 'CSRF_BLOCKED'));
    }
  }

  if (env.corsOrigins.includes(requestOrigin)) {
    return next();
  }

  return next(Errors.forbidden('Cross-origin request blocked', 'CSRF_BLOCKED'));
}
