import IORedis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient = null;
let redisHealthy = false;

export function createRedisConnection(url = env.REDIS_URL, opts = {}) {
  if (!url) return null;
  const client = new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 500, 10000);
    },
    ...opts,
  });

  client.on('ready', () => {
    redisHealthy = true;
    logger.info('Redis connected and ready');
  });
  client.on('error', (err) => {
    redisHealthy = false;
    logger.warn({ err: err.message }, 'Redis error');
  });
  client.on('close', () => {
    redisHealthy = false;
  });

  return client;
}

export function getRedis() {
  if (!env.redisConfigured) return null;
  if (!redisClient) {
    redisClient = createRedisConnection();
  }
  return redisClient;
}

export async function closeRedis() {
  if (redisClient) {
    await redisClient.quit().catch(() => {});
    redisClient = null;
    redisHealthy = false;
  }
}

export function getRedisHealth() {
  if (!env.redisConfigured) {
    return { configured: false, ok: false, status: 'not_configured' };
  }
  return {
    configured: true,
    ok: redisHealthy && redisClient?.status === 'ready',
    status: redisClient?.status || 'disconnected',
  };
}
