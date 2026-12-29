import http from 'http';
import { createApp } from './src/app.js';
import { env } from './src/config/env.js';
import { logger } from './src/config/logger.js';
import { connectDB, disconnectDB } from './src/config/db.js';
import { closeRedis } from './src/config/redis.js';
import { initSocketServer } from './src/realtime/socket.js';
import { closeQueues } from './src/queues/queues.js';
import { initWebPush } from './src/config/webpush.js';
import { drainPendingOutbox, cleanupExpiredCheckouts } from './src/workers/processors.js';
import { WorkerHeartbeat } from './src/models/WorkerHeartbeat.js';
import os from 'os';

async function start() {
  await connectDB();
  initWebPush();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  // Optional embedded outbox poller for single-service free-tier testing (e.g. Render Free).
  // In production on Hostinger KVM 2, leave EMBED_OUTBOX_POLLER unset and run `node server/worker.js` separately.
  let outboxTimer = null;
  let cleanupTimer = null;
  let heartbeatTimer = null;
  if (process.env.EMBED_OUTBOX_POLLER === 'true') {
    const workerId = `${os.hostname()}:${process.pid}:embedded`;
    const beat = () =>
      WorkerHeartbeat.findOneAndUpdate(
        { workerId },
        {
          $set: {
            hostname: os.hostname(),
            pid: process.pid,
            mode: 'mongo_outbox_only',
            lastBeatAt: new Date(),
          },
        },
        { upsert: true }
      ).catch(() => {});
    await beat();
    heartbeatTimer = setInterval(beat, 15000);
    outboxTimer = setInterval(() => {
      drainPendingOutbox({ batchSize: 15 }).catch((err) =>
        logger.warn({ err: err.message }, 'Embedded outbox poll failed')
      );
    }, 3000);
    cleanupTimer = setInterval(() => {
      cleanupExpiredCheckouts().catch(() => {});
    }, 2 * 60 * 1000);
    logger.info('Embedded outbox poller enabled (testing mode)');
  }

  httpServer.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        nodeEnv: env.NODE_ENV,
        razorpayConfigured: env.razorpayConfigured,
        pushConfigured: env.pushConfigured,
        redisConfigured: env.redisConfigured,
        aiConfigured: env.aiConfigured,
      },
      `Night Canteen API running on http://localhost:${env.PORT}`
    );
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown started');
    if (outboxTimer) clearInterval(outboxTimer);
    if (cleanupTimer) clearInterval(cleanupTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    httpServer.close(async () => {
      await closeQueues();
      await closeRedis();
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  logger.fatal({ err: err.message, stack: err.stack }, 'Failed to start API server');
  process.exit(1);
});
