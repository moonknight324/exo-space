import { cacheKey, redis } from '../config/redis.js';
import { Launch } from '../models/Launch.js';
import { Apod } from '../models/Apod.js';
import { SpaceWeather } from '../models/SpaceWeather.js';
import { fetchIssPosition } from '../external/orbital.client.js';
import { ApiError } from '../utils/ApiError.js';

const LAUNCHES_TTL_SECONDS = 600;
const APOD_TTL_SECONDS = 3600;
const WEATHER_TTL_SECONDS = 300;
const ISS_TTL_SECONDS = 10;
const ISS_STALE_TTL_SECONDS = 60;

/**
 * Returns upcoming launches with Redis read-through caching for the default feed.
 */
export async function getLaunches({ page = 1, limit = 20, provider, status } = {}) {
  const isDefaultFeed = page === 1 && limit === 20 && !provider && !status;

  if (isDefaultFeed) {
    const key = cacheKey('launches', 'upcoming');
    const cached = await redis.get(key);
    if (cached) {
      return { ...cached, cached: true };
    }

    const upcomingCutoff = new Date(Date.now() - 6 * 60 * 60 * 1000);
    let launches = await Launch.find({ net: { $gte: upcomingCutoff } })
      .sort({ net: 1 })
      .limit(20)
      .lean();

    if (launches.length === 0) {
      launches = await Launch.find().sort({ net: -1 }).limit(20).lean();
    }

    const total = await Launch.countDocuments({ net: { $gte: upcomingCutoff } });
    const payload = { launches, page: 1, limit: 20, total };

    if (launches.length > 0) {
      await redis.set(key, payload, { ex: LAUNCHES_TTL_SECONDS });
    }

    return { ...payload, cached: false };
  }

  const filter = {};
  if (provider) {
    filter['provider.name'] = { $regex: provider, $options: 'i' };
  }
  if (status) {
    filter['status.abbrev'] = status;
  }

  const skip = (page - 1) * limit;
  const [launches, total] = await Promise.all([
    Launch.find(filter).sort({ net: 1 }).skip(skip).limit(limit).lean(),
    Launch.countDocuments(filter)
  ]);

  return { launches, page, limit, total, cached: false };
}

/**
 * Returns the latest or date-specific APOD backed by Upstash Redis TTL cache.
 */
export async function getApod({ date } = {}) {
  const key = date ? cacheKey('apod', date) : cacheKey('apod', 'today');
  const cached = await redis.get(key);

  if (cached) {
    return { apod: cached, cached: true };
  }

  const apod = date
    ? await Apod.findOne({ date }).lean()
    : await Apod.findOne().sort({ date: -1 }).lean();

  if (!apod) {
    throw ApiError.notFound(
      date ? `No APOD record found for ${date}` : 'No APOD record available yet',
      'APOD_NOT_FOUND'
    );
  }

  await redis.set(key, apod, { ex: APOD_TTL_SECONDS });
  return { apod, cached: false };
}

/**
 * Returns latest NOAA Kp-index telemetry, recent history, and DONKI/flare events.
 */
export async function getSpaceWeather() {
  const key = cacheKey('weather', 'latest');
  const cached = await redis.get(key);

  if (cached) {
    return { ...cached, cached: true };
  }

  const [history, solarEvents] = await Promise.all([
    SpaceWeather.find().sort({ timeTag: -1 }).limit(24).lean(),
    redis.get(cacheKey('weather', 'solar_events'))
  ]);

  if (history.length === 0) {
    throw ApiError.notFound('No space weather telemetry available yet', 'WEATHER_NOT_FOUND');
  }

  const payload = {
    current: history[0],
    history: [...history].reverse(),
    flares: solarEvents?.flares || [],
    donkiEvents: solarEvents?.donkiEvents || []
  };

  await redis.set(key, payload, { ex: WEATHER_TTL_SECONDS });
  return { ...payload, cached: false };
}

/**
 * Returns live ISS coordinates cached for 10s in Upstash Redis,
 * falling back up to 60s on stale coordinates if upstream fails.
 */
export async function getIssPosition() {
  const key = cacheKey('iss', 'now');
  const staleKey = cacheKey('iss', 'stale');

  const cached = await redis.get(key);
  if (cached) {
    return { iss: cached, cached: true, stale: false };
  }

  try {
    const position = await fetchIssPosition();
    await Promise.all([
      redis.set(key, position, { ex: ISS_TTL_SECONDS }),
      redis.set(staleKey, position, { ex: ISS_STALE_TTL_SECONDS })
    ]);
    return { iss: position, cached: false, stale: false };
  } catch (err) {
    const stale = await redis.get(staleKey);
    if (stale) {
      return { iss: stale, cached: true, stale: true };
    }
    throw new ApiError(
      502,
      err?.message || 'Unable to fetch live ISS telemetry',
      'UPSTREAM_UNAVAILABLE'
    );
  }
}
