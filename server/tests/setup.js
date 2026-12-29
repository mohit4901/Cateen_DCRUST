import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../src/config/db.js';

let replSet;

export async function startTestDB() {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = replSet.getUri('night-canteen-test');
  await connectDB(uri);
  return uri;
}

export async function stopTestDB() {
  await disconnectDB();
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
