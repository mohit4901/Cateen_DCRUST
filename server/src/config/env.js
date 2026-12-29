import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  ADMIN_URL: z.string().url().default('http://localhost:5174'),
  API_URL: z.string().url().default('http://localhost:5000'),
  CANTEEN_ID: z.string().min(1).default('main'),
  CORS_ORIGINS: z.string().optional(),

  MONGODB_URI: z.string().optional().default('mongodb://127.0.0.1:27017/night-canteen'),
  REDIS_URL: z.string().optional().default(''),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters').optional(),
  JWT_EXPIRES_IN: z.string().default('7d'),
  SESSION_SECRET: z.string().optional(),
  ACTION_TOKEN_SECRET: z.string().optional(),
  COOKIE_DOMAIN: z.string().optional(),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default('mailto:admin@nightcanteen.example'),

  AI_PROVIDER: z.enum(['groq', 'nvidia', 'none']).optional().default('groq'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().optional().default('llama-3.1-8b-instant'),
  NVIDIA_API_KEY: z.string().optional().default(''),
  NVIDIA_MODEL: z.string().optional().default('meta/llama-3.1-8b-instruct'),

  SMS_PROVIDER: z.string().optional().default(''),
  SMS_API_KEY: z.string().optional().default(''),
  SMS_SENDER_ID: z.string().optional().default(''),

  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(3),
  CHECKOUT_EXPIRY_MINUTES: z.coerce.number().int().positive().default(15),
  ACTION_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(30),
});

export function loadEnv(overrides = {}) {
  const merged = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(merged);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  const data = parsed.data;

  // In production, refuse to boot with missing critical secrets
  if (data.NODE_ENV === 'production') {
    const requiredProd = ['MONGODB_URI', 'JWT_SECRET', 'SESSION_SECRET', 'ACTION_TOKEN_SECRET'];
    const missing = requiredProd.filter((k) => !data[k] || String(data[k]).trim() === '');
    if (missing.length > 0) {
      throw new Error(
        `Missing required production environment variables: ${missing.join(', ')}`
      );
    }
    if (!data.JWT_SECRET || data.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
  }

  const jwtSecret =
    data.JWT_SECRET || 'dev-only-jwt-secret-change-in-production-0123456789';
  const sessionSecret =
    data.SESSION_SECRET || 'dev-only-session-secret-change-in-production-012345';
  const actionTokenSecret =
    data.ACTION_TOKEN_SECRET || 'dev-only-action-secret-change-in-production-012345';

  const corsOrigins = (data.CORS_ORIGINS || `${data.CLIENT_URL},${data.ADMIN_URL}`)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    ...data,
    MONGODB_URI: data.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/night-canteen',
    JWT_SECRET: jwtSecret,
    SESSION_SECRET: sessionSecret,
    ACTION_TOKEN_SECRET: actionTokenSecret,
    corsOrigins,
    isProd: data.NODE_ENV === 'production',
    isTest: data.NODE_ENV === 'test',
    razorpayConfigured: Boolean(data.RAZORPAY_KEY_ID && data.RAZORPAY_KEY_SECRET),
    razorpayWebhookConfigured: Boolean(data.RAZORPAY_WEBHOOK_SECRET),
    pushConfigured: Boolean(data.VAPID_PUBLIC_KEY && data.VAPID_PRIVATE_KEY && data.VAPID_SUBJECT),
    redisConfigured: Boolean(data.REDIS_URL && data.REDIS_URL.trim().length > 0),
    smsConfigured: Boolean(data.SMS_PROVIDER && data.SMS_API_KEY),
    aiConfigured: Boolean(
      (data.AI_PROVIDER === 'groq' && data.GROQ_API_KEY) ||
        (data.AI_PROVIDER === 'nvidia' && data.NVIDIA_API_KEY)
    ),
  };
}

export const env = loadEnv();
