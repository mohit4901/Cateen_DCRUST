import { OutboxEvent } from '../models/OutboxEvent.js';

/**
 * Persist an outbox event (optionally within a Mongoose transaction session).
 * Idempotent via unique dedupeKey.
 */
export async function recordOutboxEvent(
  { eventType, aggregateType, aggregateId, dedupeKey, payload },
  session = null
) {
  const doc = {
    eventType,
    aggregateType,
    aggregateId: String(aggregateId),
    dedupeKey,
    payload,
    status: 'PENDING',
    nextAttemptAt: new Date(),
  };

  try {
    const opts = { upsert: true, new: true, setDefaultsOnInsert: true };
    if (session) opts.session = session;
    return await OutboxEvent.findOneAndUpdate(
      { dedupeKey },
      { $setOnInsert: doc },
      opts
    );
  } catch (err) {
    if (err.code === 11000) {
      return OutboxEvent.findOne({ dedupeKey }, null, session ? { session } : {});
    }
    throw err;
  }
}
