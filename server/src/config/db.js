import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let transactionsSupportedCache = null;

export async function connectDB(uri = env.MONGODB_URI) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
  });
  transactionsSupportedCache = null;
  logger.info({ host: mongoose.connection.host, db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    transactionsSupportedCache = null;
  }
}

export function getDbHealth() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return {
    status: states[mongoose.connection.readyState] || 'unknown',
    ok: mongoose.connection.readyState === 1,
  };
}

export async function supportsTransactions() {
  if (transactionsSupportedCache !== null) return transactionsSupportedCache;
  if (mongoose.connection.readyState !== 1) return false;
  try {
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    transactionsSupportedCache = Boolean(hello.setName || hello.msg === 'isdbgrid');
    return transactionsSupportedCache;
  } catch {
    transactionsSupportedCache = false;
    return false;
  }
}

/**
 * Run a callback inside a MongoDB transaction when running on a replica set / mongos
 * (Atlas, Docker RS, or MongoMemoryReplSet). Throws if requireTransaction is true and
 * the server is standalone; otherwise falls back cleanly so local dev against a
 * standalone mongod still functions safely with atomic single-document ops.
 */
export async function withTransaction(fn, { requireTransaction = false } = {}) {
  const canTx = await supportsTransactions();
  if (!canTx) {
    if (requireTransaction) {
      throw new Error('MongoDB replica set is required for transactional operations');
    }
    return fn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
