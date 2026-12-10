import { afterEach, vi } from 'vitest';

const TEST_ENV = vi.hoisted(() => {
  const defaults = {
    NODE_ENV: 'test',
    PORT: '5055',
    CLIENT_URL: 'http://localhost:5173',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/exospace_test',
    UPSTASH_REDIS_REST_URL: 'https://test-redis.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'test-upstash-token-123456',
    JWT_ACCESS_SECRET: 'test_access_secret_key_minimum_32_characters_long_12345',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_minimum_32_characters_long_67890',
    GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
    NASA_API_KEY: 'TEST_NASA_KEY',
    LL2_API_KEY: 'test-ll2-key',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: '123456789012345',
    CLOUDINARY_API_SECRET: 'test-cloudinary-secret'
  };

  for (const [key, value] of Object.entries(defaults)) {
    process.env[key] = value;
  }

  return defaults;
});

vi.mock('../../src/config/env.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    env: { ...actual.env }
  };
});

afterEach(async () => {
  const { env } = await import('../../src/config/env.js');
  Object.assign(env, {
    ...TEST_ENV,
    PORT: Number(TEST_ENV.PORT),
    isProd: false,
    envNamespace: 'dev'
  });
});
