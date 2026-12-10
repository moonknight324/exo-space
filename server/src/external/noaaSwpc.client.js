import { fetchJson, withRetry } from './httpClient.js';

const NOAA_KP_URL = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
const NOAA_FLARES_URL = 'https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json';

/**
 * Derives NOAA geomagnetic storm scale label from a Kp index value.
 */
export function deriveStormLevel(kpIndex) {
  if (kpIndex >= 9) return 'G5 Extreme';
  if (kpIndex >= 8) return 'G4 Severe';
  if (kpIndex >= 7) return 'G3 Strong';
  if (kpIndex >= 6) return 'G2 Moderate';
  if (kpIndex >= 5) return 'G1 Minor';
  if (kpIndex >= 4) return 'Unsettled';
  return 'Quiet';
}

function parseUtcTimeTag(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const isoString = raw.endsWith('Z') || raw.includes('+') ? raw : `${raw}Z`;
  const parsed = new Date(isoString);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Fetches recent 1-minute planetary K-index telemetry from NOAA SWPC.
 */
export async function fetchKpReadings(limit = 30) {
  const rawList = await withRetry(() => fetchJson(NOAA_KP_URL, { timeoutMs: 10000, ipv4: true }), {
    maxAttempts: 3,
    baseDelayMs: 1000
  });

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('NOAA SWPC Kp-index feed returned empty data');
  }

  const normalized = [];
  for (const item of rawList) {
    const timeTag = parseUtcTimeTag(item?.time_tag);
    const kpIndex = Number(item?.kp_index);
    if (!timeTag || Number.isNaN(kpIndex)) continue;

    const estimatedKp = Number(item?.estimated_kp);
    normalized.push({
      timeTag,
      kpIndex,
      estimatedKp: Number.isNaN(estimatedKp) ? kpIndex : estimatedKp,
      stormLevel: deriveStormLevel(kpIndex)
    });
  }

  normalized.sort((a, b) => a.timeTag - b.timeTag);
  return normalized.slice(-limit);
}

/**
 * Fetches latest GOES primary X-ray solar flare telemetry from NOAA SWPC.
 */
export async function fetchSolarFlares() {
  try {
    const data = await fetchJson(NOAA_FLARES_URL, { timeoutMs: 8000, ipv4: true });
    if (!Array.isArray(data)) return [];

    return data.slice(0, 5).map((flare) => ({
      timeTag: flare.time_tag || null,
      currentClass: flare.current_class || null,
      maxClass: flare.max_class || null,
      beginTime: flare.begin_time || null,
      maxTime: flare.max_time || null
    }));
  } catch {
    return [];
  }
}
