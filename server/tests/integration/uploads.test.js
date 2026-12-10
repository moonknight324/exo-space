import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';

setupMongoMemory();

describe('Integration: Cloudinary Uploads (/api/v1/uploads)', () => {
  it('UPL-01: generates signed Cloudinary upload parameters for valid folder', async () => {
    const { authHeader, userId } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/uploads/signature')
      .set('Authorization', authHeader)
      .send({ folder: 'sightings' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      signature: 'mocked_cloudinary_signature',
      timestamp: expect.any(Number),
      apiKey: env.CLOUDINARY_API_KEY,
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      folder: `exospace/sightings/${userId}`
    });
  });

  it('UPL-02: rejects invalid upload folder with 400 VALIDATION_ERROR', async () => {
    const { authHeader } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/uploads/signature')
      .set('Authorization', authHeader)
      .send({ folder: 'malicious_folder' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('UPL-03: returns 503 CLOUDINARY_NOT_CONFIGURED when Cloudinary env vars are empty', async () => {
    const { authHeader } = await createTestUser();
    env.CLOUDINARY_CLOUD_NAME = '';
    env.CLOUDINARY_API_KEY = '';
    env.CLOUDINARY_API_SECRET = '';

    const res = await request(app)
      .post('/api/v1/uploads/signature')
      .set('Authorization', authHeader)
      .send({ folder: 'sightings' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CLOUDINARY_NOT_CONFIGURED');
  });
});
