import { describe, expect, it } from 'vitest';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockExternal } from '../setup/externalMocks.js';
import { buildApodPayload, buildLaunchPayload, buildSpaceWeatherPayload } from '../helpers/fixtures.js';
import { cacheKey, redis } from '../../src/config/redis.js';
import { Launch } from '../../src/models/Launch.js';
import { Apod } from '../../src/models/Apod.js';
import { SpaceWeather } from '../../src/models/SpaceWeather.js';
import { SyncLog } from '../../src/models/SyncLog.js';
import {
  syncApod,
  syncLaunches,
  syncSpaceWeather
} from '../../src/services/spaceSync.service.js';

setupMongoMemory();

describe('services/spaceSync.service.js', () => {
  it('SPC-01: upserts launches by externalId, invalidates Redis cache, and records SyncLog', async () => {
    const l1 = buildLaunchPayload({ externalId: 'll2-sync-1', slug: 'launch-sync-1' });
    const l2 = buildLaunchPayload({ externalId: 'll2-sync-2', slug: 'launch-sync-2' });
    mockExternal.fetchUpcomingLaunches.mockResolvedValueOnce([l1, l2]);

    const upcomingKey = cacheKey('launches', 'upcoming');
    await redis.set(upcomingKey, { launches: ['stale'] }, { ex: 600 });

    const result = await syncLaunches('cron');

    expect(result.status).toBe('success');
    expect(result.recordsProcessed).toBe(2);

    const dbLaunches = await Launch.find().lean();
    expect(dbLaunches).toHaveLength(2);
    expect(dbLaunches.map((l) => l.externalId).sort()).toEqual(['ll2-sync-1', 'll2-sync-2']);

    expect(await redis.get(upcomingKey)).toBeNull();

    const log = await SyncLog.findOne({ jobName: 'sync_launches' }).lean();
    expect(log).toBeTruthy();
    expect(log.status).toBe('success');
    expect(log.recordsProcessed).toBe(2);
    expect(log.triggeredBy).toBe('cron');
  });

  it('SPC-02: skips sync when distributed Redis SET NX EX lock is already held', async () => {
    const lockKey = cacheKey('lock', 'sync:sync_launches');
    await redis.set(lockKey, 'locked', { nx: true, ex: 300 });

    const result = await syncLaunches('cron');

    expect(result.status).toBe('skipped');
    expect(result.recordsProcessed).toBe(0);
    expect(mockExternal.fetchUpcomingLaunches).not.toHaveBeenCalled();

    const log = await SyncLog.findOne({ jobName: 'sync_launches' }).lean();
    expect(log.status).toBe('skipped');
    expect(log.errorMessage).toMatch(/lock/i);
  });

  it('SPC-03: handles upstream failure gracefully, logs failed SyncLog, and preserves existing DB weather', async () => {
    const existingWeather = await SpaceWeather.create(
      buildSpaceWeatherPayload({ timeTag: new Date('2026-12-09T09:00:00.000Z'), kpIndex: 2.0, stormLevel: 'Quiet' })
    );

    mockExternal.fetchKpReadings.mockRejectedValueOnce(
      new Error('Request timed out after 10000ms for services.swpc.noaa.gov?api_key=SECRET123')
    );

    const result = await syncSpaceWeather('cron');

    expect(result.status).toBe('failed');
    expect(result.recordsProcessed).toBe(0);
    expect(result.errorMessage).toContain('api_key=[REDACTED]');

    const persistedWeather = await SpaceWeather.findById(existingWeather._id).lean();
    expect(persistedWeather).toBeTruthy();
    expect(persistedWeather.kpIndex).toBe(2.0);

    const log = await SyncLog.findOne({ jobName: 'sync_weather' }).lean();
    expect(log.status).toBe('failed');
    expect(log.errorMessage).toContain('api_key=[REDACTED]');
  });

  it('upserts APOD and invalidates today and date-specific Redis keys', async () => {
    const apod = buildApodPayload({ date: '2026-12-09' });
    mockExternal.fetchApod.mockResolvedValueOnce(apod);

    await redis.set(cacheKey('apod', 'today'), { stale: true }, { ex: 3600 });
    await redis.set(cacheKey('apod', '2026-12-09'), { stale: true }, { ex: 3600 });

    const result = await syncApod('admin_manual');
    expect(result.status).toBe('success');
    expect(result.recordsProcessed).toBe(1);

    const dbApod = await Apod.findOne({ date: '2026-12-09' }).lean();
    expect(dbApod.title).toBe(apod.title);
    expect(await redis.get(cacheKey('apod', 'today'))).toBeNull();
    expect(await redis.get(cacheKey('apod', '2026-12-09'))).toBeNull();
  });
});
