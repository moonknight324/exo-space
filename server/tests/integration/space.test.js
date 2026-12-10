import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { cacheKey, redis } from '../../src/config/redis.js';
import { Launch } from '../../src/models/Launch.js';
import { Apod } from '../../src/models/Apod.js';
import { SpaceWeather } from '../../src/models/SpaceWeather.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockExternal } from '../setup/externalMocks.js';
import {
  buildApodPayload,
  buildLaunchPayload,
  buildSpaceWeatherPayload
} from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Space Data API (/api/v1/space)', () => {
  it('SPC-04: GET /api/v1/space/launches serves DB on cache miss and Redis on cache hit', async () => {
    await Launch.create([
      buildLaunchPayload({ externalId: 'l-1', slug: 'launch-1', name: 'Falcon 9 Alpha' }),
      buildLaunchPayload({ externalId: 'l-2', slug: 'launch-2', name: 'Ariane 6 Beta' })
    ]);

    const first = await request(app).get('/api/v1/space/launches');
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    expect(first.body.data.launches).toHaveLength(2);
    expect(first.body.meta).toMatchObject({ page: 1, limit: 20, total: 2, cached: false });

    const second = await request(app).get('/api/v1/space/launches');
    expect(second.status).toBe(200);
    expect(second.body.success).toBe(true);
    expect(second.body.data.launches).toHaveLength(2);
    expect(second.body.meta.cached).toBe(true);
  });

  it('SPC-05: GET /api/v1/space/launches filters by provider and status and bypasses default cache', async () => {
    await Launch.create([
      buildLaunchPayload({
        externalId: 'l-spx',
        slug: 'spx-go',
        provider: { name: 'SpaceX', countryCode: 'US' },
        status: { id: 1, name: 'Go for Launch', abbrev: 'Go' }
      }),
      buildLaunchPayload({
        externalId: 'l-isro',
        slug: 'isro-tbd',
        provider: { name: 'ISRO', countryCode: 'IN' },
        status: { id: 2, name: 'To Be Determined', abbrev: 'TBD' }
      })
    ]);

    const res = await request(app).get('/api/v1/space/launches?provider=SpaceX&status=Go');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.launches).toHaveLength(1);
    expect(res.body.data.launches[0].externalId).toBe('l-spx');
    expect(res.body.meta.cached).toBe(false);
  });

  it('SPC-06: GET /api/v1/space/apod returns today and date-specific APOD with cached flag', async () => {
    await Apod.create([
      buildApodPayload({ date: '2026-12-08', title: 'Older Nebula' }),
      buildApodPayload({ date: '2026-12-09', title: 'Target Galaxy' })
    ]);

    const todayFirst = await request(app).get('/api/v1/space/apod');
    expect(todayFirst.status).toBe(200);
    expect(todayFirst.body.success).toBe(true);
    expect(todayFirst.body.data.apod.date).toBe('2026-12-09');
    expect(todayFirst.body.meta.cached).toBe(false);

    const todaySecond = await request(app).get('/api/v1/space/apod');
    expect(todaySecond.status).toBe(200);
    expect(todaySecond.body.meta.cached).toBe(true);

    const byDate = await request(app).get('/api/v1/space/apod?date=2026-12-08');
    expect(byDate.status).toBe(200);
    expect(byDate.body.data.apod.title).toBe('Older Nebula');
    expect(byDate.body.meta.cached).toBe(false);
  });

  it('SPC-07: GET /api/v1/space/weather returns current, history, flares, and donkiEvents', async () => {
    await SpaceWeather.create([
      buildSpaceWeatherPayload({ timeTag: new Date('2026-12-09T10:00:00.000Z'), kpIndex: 3 }),
      buildSpaceWeatherPayload({
        timeTag: new Date('2026-12-09T11:00:00.000Z'),
        kpIndex: 5.5,
        stormLevel: 'G1 Minor'
      })
    ]);

    await redis.set(
      cacheKey('weather', 'solar_events'),
      {
        flares: [{ currentClass: 'M1.2' }],
        donkiEvents: [{ activityId: 'GST-1', eventType: 'GST' }]
      },
      { ex: 900 }
    );

    const res = await request(app).get('/api/v1/space/weather');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.current.kpIndex).toBe(5.5);
    expect(res.body.data.history).toHaveLength(2);
    expect(res.body.data.flares).toHaveLength(1);
    expect(res.body.data.donkiEvents).toHaveLength(1);
    expect(res.body.meta.cached).toBe(false);
  });

  it('SPC-08: GET /api/v1/space/iss returns fresh coordinates and falls back to stale cache when upstream fails', async () => {
    mockExternal.fetchIssPosition.mockResolvedValueOnce({
      latitude: 51.5074,
      longitude: -0.1278,
      timestamp: 1733745600,
      source: 'open-notify'
    });

    const freshRes = await request(app).get('/api/v1/space/iss');
    expect(freshRes.status).toBe(200);
    expect(freshRes.body.success).toBe(true);
    expect(freshRes.body.data.iss.latitude).toBe(51.5074);
    expect(freshRes.body.meta).toMatchObject({ cached: false, stale: false });

    // Expire the 10s live key while keeping the 60s stale key intact
    await redis.del(cacheKey('iss', 'now'));
    mockExternal.fetchIssPosition.mockRejectedValueOnce(new Error('Open Notify timeout'));

    const staleRes = await request(app).get('/api/v1/space/iss');
    expect(staleRes.status).toBe(200);
    expect(staleRes.body.success).toBe(true);
    expect(staleRes.body.data.iss.latitude).toBe(51.5074);
    expect(staleRes.body.meta).toMatchObject({ cached: true, stale: true });
  });
});
