import { fetchJson } from './httpClient.js';

const OPEN_NOTIFY_ISS_URL = 'http://api.open-notify.org/iss-now.json';
const WHERETHEISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544';

/**
 * Fetches live ISS coordinates from Open Notify with WhereTheISS.at fallback.
 */
export async function fetchIssPosition() {
  try {
    const data = await fetchJson(OPEN_NOTIFY_ISS_URL, { timeoutMs: 6000, ipv4: true });
    const lat = Number(data?.iss_position?.latitude);
    const lng = Number(data?.iss_position?.longitude);

    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      return {
        latitude: lat,
        longitude: lng,
        timestamp: Number(data.timestamp) || Math.floor(Date.now() / 1000),
        source: 'open-notify'
      };
    }
  } catch {
    // Fallback to WhereTheISS.at
  }

  const fallback = await fetchJson(WHERETHEISS_URL, { timeoutMs: 6000, ipv4: true });
  const lat = Number(fallback?.latitude);
  const lng = Number(fallback?.longitude);

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    throw new Error('Unable to resolve live ISS position from upstream providers');
  }

  return {
    latitude: lat,
    longitude: lng,
    timestamp: Number(fallback.timestamp) || Math.floor(Date.now() / 1000),
    altitudeKm: typeof fallback.altitude === 'number' ? Number(fallback.altitude.toFixed(2)) : undefined,
    velocityKmh: typeof fallback.velocity === 'number' ? Number(fallback.velocity.toFixed(2)) : undefined,
    source: 'wheretheiss'
  };
}
