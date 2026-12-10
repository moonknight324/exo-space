import { env } from '../config/env.js';
import { fetchJson, stripHtml, withRetry } from './httpClient.js';

const WP_APOD_URL = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic';
const NASA_APOD_FALLBACK_URL = 'https://api.nasa.gov/planetary/apod';
const NASA_DONKI_BASE_URL = 'https://api.nasa.gov/DONKI';

function extractVideoUrl(entry) {
  const sources = [entry.explanation, entry.basic_html].filter(Boolean).join(' ');
  const match = sources.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=[^\s"'<>]+|youtu\.be\/[^\s"'<>]+|vimeo\.com\/[^\s"'<>]+)/i);
  return match?.[0] || entry.url || entry.permalink || entry.hdurl;
}

function normalizeWpApod(entry) {
  const mediaType = entry.media_type === 'video' ? 'video' : 'image';
  const url =
    mediaType === 'video'
      ? extractVideoUrl(entry)
      : entry.hdurl || entry.url || entry.permalink;

  const cleanExplanation = stripHtml(entry.explanation).replace(/^Explanation:\s*/i, '');
  const cleanCopyright = stripHtml(entry.copyright || entry.credit) || 'Public Domain';

  return {
    date: entry.date,
    title: stripHtml(entry.title) || 'Astronomy Picture of the Day',
    explanation: cleanExplanation || 'No explanation provided.',
    mediaType,
    url,
    hdUrl: entry.hdurl || undefined,
    copyright: cleanCopyright
  };
}

function normalizeLegacyApod(entry) {
  return {
    date: entry.date,
    title: entry.title || 'Astronomy Picture of the Day',
    explanation: entry.explanation || 'No explanation provided.',
    mediaType: entry.media_type === 'video' ? 'video' : 'image',
    url: entry.url,
    hdUrl: entry.hdurl || undefined,
    copyright: entry.copyright?.trim() || 'Public Domain'
  };
}

/**
 * Fetches NASA APOD from science.nasa.gov wp-json apod-basic first,
 * falling back to api.nasa.gov/planetary/apod if unavailable.
 */
export async function fetchApod(targetDate) {
  try {
    const wpEntries = await withRetry(
      () => fetchJson(`${WP_APOD_URL}?per_page=5`, { timeoutMs: 10000 }),
      { maxAttempts: 2, baseDelayMs: 1000 }
    );

    if (Array.isArray(wpEntries) && wpEntries.length > 0) {
      const selected = targetDate
        ? wpEntries.find((item) => item?.date === targetDate)
        : wpEntries[0];

      if (selected?.date && (selected.hdurl || selected.url || selected.permalink)) {
        return normalizeWpApod(selected);
      }
    }
  } catch {
    // Fall through to official NASA APOD API fallback
  }

  const query = new URLSearchParams({ api_key: env.NASA_API_KEY });
  if (targetDate) {
    query.set('date', targetDate);
  }

  const legacy = await withRetry(
    () => fetchJson(`${NASA_APOD_FALLBACK_URL}?${query.toString()}`, { timeoutMs: 10000 }),
    { maxAttempts: 2, baseDelayMs: 1000 }
  );

  if (!legacy?.date || !legacy?.url) {
    throw new Error('NASA APOD response missing required date or url fields');
  }

  return normalizeLegacyApod(legacy);
}

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Fetches recent CME, solar flare (FLR), and geomagnetic storm (GST) narratives
 * from NASA DONKI. Individual endpoint failures degrade gracefully to empty arrays.
 */
export async function fetchDonkiSolarEvents(days = 7) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const query = new URLSearchParams({
    startDate: formatUtcDate(start),
    endDate: formatUtcDate(end),
    api_key: env.NASA_API_KEY
  }).toString();

  const endpoints = [
    { type: 'GST', url: `${NASA_DONKI_BASE_URL}/GST?${query}` },
    { type: 'FLR', url: `${NASA_DONKI_BASE_URL}/FLR?${query}` },
    { type: 'CME', url: `${NASA_DONKI_BASE_URL}/CME?${query}` }
  ];

  const results = await Promise.allSettled(
    endpoints.map(({ url }) => fetchJson(url, { timeoutMs: 8000 }))
  );

  const events = [];

  results.forEach((result, index) => {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) return;
    const eventType = endpoints[index].type;

    for (const item of result.value.slice(-5)) {
      events.push({
        activityId: item.gstID || item.flrID || item.activityID || `${eventType}-${item.startTime}`,
        eventType,
        startTime: item.startTime || null,
        peakTime: item.peakTime || null,
        classType: item.classType || null,
        kpMax: Array.isArray(item.allKpIndex) && item.allKpIndex.length > 0
          ? Math.max(...item.allKpIndex.map((k) => Number(k.kpIndex) || 0))
          : null,
        note: item.note || null,
        link: item.link || null
      });
    }
  });

  return events.sort((a, b) => new Date(b.startTime || 0) - new Date(a.startTime || 0)).slice(0, 12);
}
