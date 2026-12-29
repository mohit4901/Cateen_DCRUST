import { Queue } from 'bullmq';
import { createRedisConnection } from '../config/redis.js';
import { env } from '../config/env.js';
import { QUEUE_NAMES } from './queueNames.js';

let connection = null;
const queues = {};

function getQueueConnection() {
  if (!env.redisConfigured) return null;
  if (!connection) {
    connection = createRedisConnection();
  }
  return connection;
}

export function getQueue(name) {
  const conn = getQueueConnection();
  if (!conn) return null;
  if (!queues[name]) {
    queues[name] = new Queue(name, {
      connection: conn,
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: { age: 3600 * 24, count: 1000 },
        removeOnFail: { age: 3600 * 24 * 7, count: 2000 },
      },
    });
  }
  return queues[name];
}

export async function closeQueues() {
  for (const q of Object.values(queues)) {
    await q.close().catch(() => {});
  }
  if (connection) {
    await connection.quit().catch(() => {});
    connection = null;
  }
}

export { QUEUE_NAMES };
