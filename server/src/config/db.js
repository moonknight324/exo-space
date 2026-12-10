import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * Establishes the MongoDB connection using Mongoose.
 */
export async function connectDB() {
  mongoose.set('strictQuery', true);

  const connection = await mongoose.connect(env.MONGODB_URI);
  console.info(`[DB] MongoDB connected: ${connection.connection.host}`);
  return connection;
}

/**
 * Gracefully closes the active MongoDB connection.
 */
export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.info('[DB] MongoDB connection closed');
  }
}
