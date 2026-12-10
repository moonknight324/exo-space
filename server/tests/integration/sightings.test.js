import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Post } from '../../src/models/Post.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';
import { buildPostPayload } from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Geospatial Sightings (/api/v1/sightings)', () => {
  it('GEO-01: returns nearby non-hidden sightings within radiusKm with computed distanceKm', async () => {
    const { userId } = await createTestUser();

    await Post.create([
      buildPostPayload(userId, {
        postType: 'aurora_sighting',
        title: 'Tromso Visible Aurora',
        location: { type: 'Point', coordinates: [18.9553, 69.6492], placeName: 'Tromso' },
        isVerifiedSighting: true
      }),
      buildPostPayload(userId, {
        postType: 'aurora_sighting',
        title: 'Tromso Hidden Aurora',
        location: { type: 'Point', coordinates: [18.9553, 69.6492], placeName: 'Tromso' },
        isHidden: true
      }),
      buildPostPayload(userId, {
        postType: 'sky_sighting',
        title: 'Jaipur ISS Pass',
        location: { type: 'Point', coordinates: [75.7873, 26.9124], placeName: 'Jaipur' },
        isVerifiedSighting: true
      })
    ]);

    const res = await request(app).get('/api/v1/sightings/nearby?lat=69.65&lng=18.95&radiusKm=50');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.sightings).toHaveLength(1);
    expect(res.body.data.sightings[0].title).toBe('Tromso Visible Aurora');
    expect(res.body.data.sightings[0].distanceKm).toBeLessThan(1);
    expect(res.body.meta).toMatchObject({ count: 1, radiusKm: 50 });
  });

  it('GEO-02: rejects out-of-range coordinates with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).get('/api/v1/sightings/nearby?lat=120&lng=200');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
