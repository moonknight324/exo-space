import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { User } from '../../src/models/User.js';
import { Launch } from '../../src/models/Launch.js';
import { Apod } from '../../src/models/Apod.js';
import { SpaceWeather } from '../../src/models/SpaceWeather.js';
import { NewsArticle } from '../../src/models/NewsArticle.js';
import { Post } from '../../src/models/Post.js';
import { Comment } from '../../src/models/Comment.js';
import { SyncLog } from '../../src/models/SyncLog.js';

let mongoServer = null;

export const ALL_MODELS = [
  User,
  Launch,
  Apod,
  SpaceWeather,
  NewsArticle,
  Post,
  Comment,
  SyncLog
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOWNLOAD_DIR = path.resolve(__dirname, '../../node_modules/.cache/mongodb-memory-server');

export async function connectMongoMemory() {
  mongoServer = await MongoMemoryServer.create({
    binary: {
      downloadDir: DOWNLOAD_DIR
    }
  });
  const uri = mongoServer.getUri();

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);

  await Promise.all(ALL_MODELS.map((Model) => Model.init()));
}

export async function clearMongoCollections() {
  await Promise.all(ALL_MODELS.map((Model) => Model.deleteMany({})));
}

export async function disconnectMongoMemory() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}

export function setupMongoMemory() {
  beforeAll(async () => {
    await connectMongoMemory();
  });

  afterEach(async () => {
    await clearMongoCollections();
  });

  afterAll(async () => {
    await disconnectMongoMemory();
  });
}
