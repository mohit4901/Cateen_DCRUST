import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.isProd ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'token',
      'actionToken',
      'keys.p256dh',
      'keys.auth',
      'razorpaySignature',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'night-canteen',
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
