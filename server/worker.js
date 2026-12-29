import os from 'os';
import { Worker } from 'bullmq';
import { connectDB, disconnectDB } from './src/config/db.js';
import { createRedisConnection, closeRedis } from './src/config/redis.js';
import { env } from './src/config/env.js';
import { logger } from './src/config/logger.js';
import { initWebPush } from './src/config/webpush.js';
import { getQueue, closeQueues, QUEUE_NAMES } from './src/queues/queues.js';
import { JOB_NAMES } from './src/queues/queueNames.js';
import { WorkerHeartbeat } from './src/models/WorkerHeartbeat.js';
import {
  drainPendingOutbox,
  cleanupExpiredCheckouts,
  warmRecommendationCache,
} from './src/workers/processors.js';
import {
  dispatchAdminNewOrderPush,
  dispatchStudentOrderStatusPush,
} from './src/services/pushService.js';
import { processRefund } from './src/services/refundService.js';

/**
 * Separate Background Worker Process.
 * Runs BullMQ job workers (when REDIS_URL is configured) + persistent Outbox poller
 * so paid-order notifications, refunds, and expired checkout cleanup are resilient
 * across HTTP restarts and crashes.
 */
async function startWorker() {
  await connectDB();
  initWebPush();

  const workers = [];
  let queues = null;

  if (env.redisConfigured) {
    const conn = createRedisConnection();
    queues = {
      notifications: getQueue(QUEUE_NAMES.NOTIFICATIONS),
      payments: getQueue(QUEUE_NAMES.PAYMENTS),
      refunds: getQueue(QUEUE_NAMES.REFUNDS),
      maintenance: getQueue(QUEUE_NAMES.MAINTENANCE),
    };

    const notifWorker = new Worker(
      QUEUE_NAMES.NOTIFICATIONS,
      async (job) => {
        if (job.name === JOB_NAMES.ADMIN_ORDER_PUSH) {
          return dispatchAdminNewOrderPush(job.data);
        }
        if (job.name === JOB_NAMES.STUDENT_STATUS_PUSH) {
          return dispatchStudentOrderStatusPush(job.data);
        }
        return null;
      },
      { connection: conn, concurrency: 5 }
    );

    const refundWorker = new Worker(
      QUEUE_NAMES.REFUNDS,
      async (job) => {
        if (job.name === JOB_NAMES.PROCESS_REFUND) {
          return processRefund(job.data.refundId);
        }
        return null;
      },
      { connection: conn, concurrency: 2 }
    );

    const maintenanceWorker = new Worker(
      QUEUE_NAMES.MAINTENANCE,
      async (job) => {
        if (job.name === JOB_NAMES.CLEANUP_EXPIRED_CHECKOUTS) {
          return cleanupExpiredCheckouts();
        }
        if (job.name === JOB_NAMES.WARM_RECOMMENDATIONS) {
          return warmRecommendationCache();
        }
        return null;
      },
      { connection: conn, concurrency: 1 }
    );

    for (const w of [notifWorker, refundWorker, maintenanceWorker]) {
      w.on('failed', (job, err) => {
        logger.error({ queue: w.name, jobId: job?.id, err: err.message }, 'BullMQ job failed');
      });
      workers.push(w);
    }

    // Repeatable maintenance jobs via BullMQ
    await queues.maintenance.add(
      JOB_NAMES.CLEANUP_EXPIRED_CHECKOUTS,
      {},
      { repeat: { every: 2 * 60 * 1000 }, jobId: 'repeat-cleanup-checkouts' }
    );
    await queues.maintenance.add(
      JOB_NAMES.WARM_RECOMMENDATIONS,
      {},
      { repeat: { every: 5 * 60 * 1000 }, jobId: 'repeat-warm-recs' }
    );

    logger.info('BullMQ workers started with Redis');
  } else {
    logger.warn(
      'REDIS_URL is not configured — running direct MongoDB outbox poller only. Configure Redis for production BullMQ queues.'
    );
  }

  // Persistent worker heartbeat so /api/health/worker can detect silent worker crashes
  const workerId = `${os.hostname()}:${process.pid}`;
  const mode = env.redisConfigured ? 'bullmq_redis' : 'mongo_outbox_only';
  const startedAt = new Date();
  let totalProcessed = 0;

  const beat = async () => {
    try {
      await WorkerHeartbeat.findOneAndUpdate(
        { workerId },
        {
          $set: {
            hostname: os.hostname(),
            pid: process.pid,
            mode,
            lastBeatAt: new Date(),
            startedAt,
            processedOutboxCount: totalProcessed,
          },
        },
        { upsert: true }
      );
    } catch (err) {
      logger.warn({ err: err.message }, 'Worker heartbeat write failed');
    }
  };
  await beat();
  const heartbeatInterval = setInterval(beat, 15000);

  // Persistent MongoDB outbox poll loop (every 2 seconds)
  let stopping = false;
  const pollOutbox = async () => {
    while (!stopping) {
      try {
        totalProcessed += await drainPendingOutbox({ batchSize: 25, queues });
      } catch (err) {
        logger.error({ err: err.message }, 'Outbox poll cycle error');
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  };
  pollOutbox();

  const cleanupFallback = !env.redisConfigured
    ? setInterval(() => {
        cleanupExpiredCheckouts().catch((err) =>
          logger.error({ err: err.message }, 'Expired checkout cleanup failed')
        );
      }, 2 * 60 * 1000)
    : null;

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Worker shutting down');
    stopping = true;
    clearInterval(heartbeatInterval);
    if (cleanupFallback) clearInterval(cleanupFallback);
    for (const w of workers) {
      await w.close().catch(() => {});
    }
    await closeQueues();
    await closeRedis();
    await disconnectDB();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startWorker().catch((err) => {
  logger.fatal({ err: err.message }, 'Worker startup failed');
  process.exit(1);
});
