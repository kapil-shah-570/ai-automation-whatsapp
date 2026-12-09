import { afterAll, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { connectMongo, disconnectMongo } from '../src/database/mongo';
import { closeRedis } from '../src/database/redis';
import { closeQueues } from '../src/queue/queues';
import { closeBullConnections } from '../src/queue/connection';

beforeAll(async () => {
  await connectMongo(process.env.MONGODB_URI);
  if (!(globalThis as { __dbReset?: boolean }).__dbReset) {
    await mongoose.connection.dropDatabase();
  }
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
});

afterAll(async () => {
  await closeQueues();
  await closeBullConnections();
  await closeRedis();
  await disconnectMongo();
});
