import { cacheKey, redis } from '../config/redis.js';
import { Launch } from '../models/Launch.js';
import { Apod } from '../models/Apod.js';
import { SpaceWeather } from '../models/SpaceWeather.js';
import { SyncLog } from '../models/SyncLog.js';
import { fetchUpcomingLaunches } from '../external/launchLibrary.client.js';
import { fetchApod, fetchDonkiSolarEvents } from '../external/nasa.client.js';
import { fetchKpReadings, fetchSolarFlares } from '../external/noaaSwpc.client.js';
import { redactSensitiveText } from '../external/httpClient.js';
import { emitSpaceWeatherAlert } from '../sockets/socketServer.js';
import { ApiError } from '../utils/ApiError.js';

const LOCK_TTL_SECONDS = 300;
const AURORA_COOLDOWN_SECONDS = 3 * 60 * 60;

async function runLockedSync(jobName, triggeredBy, workerFn) {
  const startedAt = Date.now();
  const lockKey = cacheKey('lock', `sync:${jobName}`);
  const acquired = await redis.set(lockKey, 'locked', { nx: true, ex: LOCK_TTL_SECONDS });

  if (!acquired) {
    const durationMs = Date.now() - startedAt;
    const errorMessage = 'Distributed sync lock is already held by another worker';

    await SyncLog.create({
      jobName,
      status: 'skipped',
      recordsProcessed: 0,
      durationMs,
      errorMessage,
      triggeredBy
    });

    return {
      jobName,
      status: 'skipped',
      recordsProcessed: 0,
      durationMs,
      errorMessage,
      triggeredBy
    };
  }

  try {
    const recordsProcessed = await workerFn();
    const durationMs = Date.now() - startedAt;

    await SyncLog.create({
      jobName,
      status: 'success',
      recordsProcessed,
      durationMs,
      errorMessage: null,
      triggeredBy
    });

    return {
      jobName,
      status: 'success',
      recordsProcessed,
      durationMs,
      errorMessage: null,
      triggeredBy
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const errorMessage = redactSensitiveText(err?.message || 'Unexpected sync error');

    await SyncLog.create({
      jobName,
      status: 'failed',
      recordsProcessed: 0,
      durationMs,
      errorMessage,
      triggeredBy
    });

    console.error(`[SYNC:${jobName}] Failed (${durationMs}ms):`, errorMessage);

    if (triggeredBy === 'admin_manual') {
      throw new ApiError(502, `Manual sync failed for ${jobName}: ${errorMessage}`, 'UPSTREAM_SYNC_FAILED');
    }

    return {
      jobName,
      status: 'failed',
      recordsProcessed: 0,
      durationMs,
      errorMessage,
      triggeredBy
    };
  } finally {
    await redis.del(lockKey).catch(() => {});
  }
}

/**
 * Syncs upcoming launches from Launch Library 2 v2.3.0 into MongoDB
 * and invalidates the Redis upcoming launches cache.
 */
export async function syncLaunches(triggeredBy = 'cron') {
  return runLockedSync('sync_launches', triggeredBy, async () => {
    const launches = await fetchUpcomingLaunches(20);
    if (launches.length === 0) {
      return 0;
    }

    const ops = launches.map((launch) => ({
      updateOne: {
        filter: { externalId: launch.externalId },
        update: { $set: launch },
        upsert: true
      }
    }));

    await Launch.bulkWrite(ops, { ordered: false });
    await redis.del(cacheKey('launches', 'upcoming'));

    return launches.length;
  });
}

/**
 * Syncs today's APOD from science.nasa.gov (with NASA API fallback)
 * and invalidates the Redis APOD cache.
 */
export async function syncApod(triggeredBy = 'cron', targetDate = undefined) {
  return runLockedSync('sync_apod', triggeredBy, async () => {
    const apod = await fetchApod(targetDate);

    await Apod.findOneAndUpdate(
      { date: apod.date },
      { $set: apod },
      { upsert: true, returnDocument: 'after' }
    );

    await redis.del(cacheKey('apod', 'today'), cacheKey('apod', apod.date));
    return 1;
  });
}

/**
 * Syncs NOAA SWPC Kp-index readings & flares + NASA DONKI solar events
 * into MongoDB/Redis and invalidates the weather cache.
 */
export async function syncSpaceWeather(triggeredBy = 'cron') {
  return runLockedSync('sync_weather', triggeredBy, async () => {
    const [readings, flares, donkiEvents] = await Promise.all([
      fetchKpReadings(30),
      fetchSolarFlares(),
      fetchDonkiSolarEvents(7)
    ]);

    if (readings.length === 0) {
      return 0;
    }

    const latest = readings[readings.length - 1];
    let auroraAlertTriggered = false;

    if (latest.kpIndex >= 5) {
      const cooldownKey = cacheKey('weather', 'aurora_alert_cooldown');
      const alertAcquired = await redis.set(cooldownKey, '1', {
        nx: true,
        ex: AURORA_COOLDOWN_SECONDS
      });
      if (alertAcquired) {
        auroraAlertTriggered = true;
      }
    }

    const ops = readings.map((entry, idx) => {
      const isLatest = idx === readings.length - 1;
      const updateDoc = isLatest
        ? { ...entry, ...(auroraAlertTriggered ? { auroraAlertTriggered: true } : {}) }
        : entry;

      return {
        updateOne: {
          filter: { timeTag: entry.timeTag },
          update: { $set: updateDoc },
          upsert: true
        }
      };
    });

    await SpaceWeather.bulkWrite(ops, { ordered: false });

    await Promise.all([
      redis.set(
        cacheKey('weather', 'solar_events'),
        { flares, donkiEvents, updatedAt: new Date().toISOString() },
        { ex: 900 }
      ),
      redis.del(cacheKey('weather', 'latest'))
    ]);

    if (auroraAlertTriggered) {
      emitSpaceWeatherAlert({
        kpIndex: latest.kpIndex,
        estimatedKp: latest.estimatedKp,
        stormLevel: latest.stormLevel,
        timeTag: latest.timeTag,
        timestamp: new Date().toISOString()
      });
    }

    return readings.length;
  });
}

const SYNC_SOURCE_MAP = {
  launches: syncLaunches,
  sync_launches: syncLaunches,
  apod: syncApod,
  sync_apod: syncApod,
  weather: syncSpaceWeather,
  sync_weather: syncSpaceWeather
};

/**
 * Dispatches a manual sync run by source alias or job name.
 */
export async function triggerSyncBySource(source, triggeredBy = 'admin_manual') {
  const handler = SYNC_SOURCE_MAP[source];
  if (!handler) {
    throw ApiError.badRequest(`Unsupported sync source: ${source}`, [], 'INVALID_SYNC_SOURCE');
  }

  return handler(triggeredBy);
}
