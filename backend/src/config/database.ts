import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export async function connectDatabase(): Promise<typeof mongoose> {
  try {
    mongoose.connection.on('connected', () => {
      logger.info('MongoDB connection established successfully.');
    });

    mongoose.connection.on('error', (err) => {
      logger.error(`MongoDB connection error: ${err.message}`);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB connection lost. Reconnecting...');
    });

    // Ensure public DNS servers are used before MongoDB Atlas SRV resolution
    dns.setServers(['8.8.8.8', '8.8.4.4']);

    const conn = await mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME,
      serverSelectionTimeoutMS: 5000,
      autoIndex: true,
    });

    const connectedDbName = mongoose.connection.db?.databaseName || mongoose.connection.name;
    if (
      !connectedDbName ||
      connectedDbName !== env.MONGODB_DB_NAME ||
      connectedDbName === 'test' ||
      connectedDbName === 'admin' ||
      connectedDbName === env.HRMS_DB_NAME
    ) {
      logger.error(
        `Database safety check failed: expected '${env.MONGODB_DB_NAME}', got '${connectedDbName || 'unknown'}'. Refusing to start.`
      );
      await mongoose.disconnect();
      process.exit(1);
    }

    return conn;
  } catch (error) {
    logger.error(`Failed to connect to MongoDB: ${(error as Error).message}`);
    throw error;
  }
}

export async function disconnectDatabase(): Promise<void> {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected cleanly.');
  } catch (error) {
    logger.error(`Error during MongoDB disconnection: ${(error as Error).message}`);
  }
}
