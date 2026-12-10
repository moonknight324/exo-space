import { env } from '../config/env.js';
import { fetchJson, withRetry } from './httpClient.js';

const LL2_BASE_URL = 'https://ll.thespacedevs.com/2.3.0';

function normalizeLaunch(item) {
  const provider = item.launch_service_provider || {};
  const countryCode =
    provider.country_code ||
    provider.country?.[0]?.alpha_2_code ||
    item.pad?.country?.alpha_2_code ||
    item.pad?.location?.country?.alpha_2_code ||
    '';

  const config = item.rocket?.configuration || {};
  const familyName = config.families?.[0]?.name || config.family || '';
  const rawVideos = item.vid_urls ?? item.vidURLs ?? [];

  const vidUrls = Array.isArray(rawVideos)
    ? rawVideos
        .filter((v) => v && typeof v.url === 'string' && v.url.length > 0)
        .map((v) => ({
          title: v.title || 'Mission Livestream',
          url: v.url
        }))
    : [];

  const imageUrl =
    typeof item.image === 'string'
      ? item.image
      : item.image?.image_url || item.image?.thumbnail_url || '';

  return {
    externalId: String(item.id),
    name: item.name,
    slug: item.slug || String(item.id),
    net: new Date(item.net),
    status: {
      id: item.status?.id ?? null,
      name: item.status?.name || 'TBD',
      abbrev: item.status?.abbrev || 'TBD'
    },
    provider: {
      name: provider.name || 'Unknown Provider',
      countryCode
    },
    rocket: {
      name: config.name || config.full_name || 'Unknown Rocket',
      family: familyName
    },
    mission: {
      name: item.mission?.name || '',
      description: item.mission?.description || '',
      type: item.mission?.type || '',
      orbit: item.mission?.orbit?.name || item.mission?.orbit?.abbrev || ''
    },
    pad: {
      name: item.pad?.name || '',
      locationName: item.pad?.location?.name || '',
      latitude: typeof item.pad?.latitude === 'number' ? item.pad.latitude : null,
      longitude: typeof item.pad?.longitude === 'number' ? item.pad.longitude : null
    },
    imageUrl,
    webcastLive: Boolean(item.webcast_live),
    vidUrls,
    lastSyncedAt: new Date()
  };
}

/**
 * Fetches upcoming orbital launches from Launch Library 2 v2.3.0.
 */
export async function fetchUpcomingLaunches(limit = 20) {
  const url = `${LL2_BASE_URL}/launches/upcoming/?mode=detailed&limit=${limit}`;
  const headers = env.LL2_API_KEY ? { Authorization: `Token ${env.LL2_API_KEY}` } : {};

  const payload = await withRetry(() => fetchJson(url, { headers, timeoutMs: 12000 }), {
    maxAttempts: 3,
    baseDelayMs: 1500
  });

  const results = Array.isArray(payload?.results) ? payload.results : [];
  return results.filter((item) => item?.id && item?.net).map(normalizeLaunch);
}
