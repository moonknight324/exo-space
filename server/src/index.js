import http from 'node:http';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { redis } from './config/redis.js';
import { initScheduler, stopScheduler } from './jobs/scheduler.js';
import { initSocketServer, closeSocketServer } from './sockets/socketServer.js';
import app from './app.js';

async function bootstrap() {
  await connectDB();

  await redis.ping();
  console.info('[REDIS] Upstash Redis connected');

  initScheduler();

  const server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.PORT, () => {
    console.info(`[LINK->http://localhost:${env.PORT}][SERVER] Exo Space API listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.info(`[SERVER] ${signal} received, shutting down gracefully...`);
    stopScheduler();
    await closeSocketServer();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[BOOTSTRAP] Fatal startup error:', err);
  process.exit(1);
});
