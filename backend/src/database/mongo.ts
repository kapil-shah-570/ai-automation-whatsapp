import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../common/logger';

mongoose.set('strictQuery', true);

export const connectMongo = async (uri = env.MONGODB_URI) => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
};

export const disconnectMongo = () => mongoose.disconnect();

/** True when connected to a replica set / mongos (multi-document transactions supported). */
export const supportsTransactions = async () => {
  const admin = mongoose.connection.db?.admin();
  if (!admin) return false;
  const hello = await admin.command({ hello: 1 });
  return Boolean(hello.setName || hello.msg === 'isdbgrid');
};

/** Runs fn inside a transaction when supported, otherwise without one. */
export const withOptionalTransaction = async <T>(fn: (session?: mongoose.ClientSession) => Promise<T>): Promise<T> => {
  if (!(await supportsTransactions())) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};
