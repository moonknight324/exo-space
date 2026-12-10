import http from 'node:http';
import https from 'node:https';

/**
 * Strips any sensitive query parameters (such as api_key) from error strings.
 */
export function redactSensitiveText(text) {
  if (!text) return '';
  return String(text).replace(/(api_key=)[^&\s]+/gi, '$1[REDACTED]');
}

/**
 * Performs an HTTP/HTTPS GET request forcing IPv4 by default to prevent
 * IPv6 ECONNRESET issues on upstream endpoints (e.g., NOAA SWPC).
 */
export function fetchJson(urlString, options = {}, redirectCount = 0) {
  const { headers = {}, timeoutMs = 10000, ipv4 = true } = options;

  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlString);
    const transport = parsedUrl.protocol === 'https:' ? https : http;

    const req = transport.request(
      parsedUrl,
      {
        method: 'GET',
        family: ipv4 ? 4 : undefined,
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ExoSpace/1.0 (+https://exospace.app)',
          ...headers
        }
      },
      (res) => {
        const status = res.statusCode ?? 0;

        if ([301, 302, 307, 308].includes(status) && res.headers.location && redirectCount < 3) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsedUrl).toString();
          resolve(fetchJson(nextUrl, options, redirectCount + 1));
          return;
        }

        let rawBody = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          rawBody += chunk;
        });

        res.on('end', () => {
          if (status < 200 || status >= 300) {
            const err = new Error(`Upstream HTTP ${status} from ${parsedUrl.hostname}${parsedUrl.pathname}`);
            err.status = status;
            err.bodyPreview = rawBody.slice(0, 200);
            reject(err);
            return;
          }

          try {
            resolve(JSON.parse(rawBody));
          } catch {
            const err = new Error(`Invalid JSON response from ${parsedUrl.hostname}${parsedUrl.pathname}`);
            err.status = 502;
            reject(err);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms for ${parsedUrl.hostname}`));
    });

    req.on('error', (err) => {
      err.message = redactSensitiveText(err.message);
      reject(err);
    });

    req.end();
  });
}

/**
 * Retries an async operation with exponential backoff for transient or 5xx/429 errors.
 */
export async function withRetry(fn, { maxAttempts = 3, baseDelayMs = 1000 } = {}) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err?.status;
      const isNonRetryableClientError = status && status >= 400 && status < 500 && status !== 429;

      if (attempt >= maxAttempts || isNonRetryableClientError) {
        break;
      }

      const delay = baseDelayMs * 2 ** (attempt - 1);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  throw lastError;
}

const NAMED_HTML_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&rsquo;': '\u2019',
  '&lsquo;': '\u2018',
  '&rdquo;': '\u201d',
  '&ldquo;': '\u201c',
  '&ndash;': '\u2013',
  '&mdash;': '\u2014'
};

/**
 * Strips HTML markup and decodes common HTML entities into plain readable text.
 */
export function stripHtml(input) {
  if (!input || typeof input !== 'string') return '';

  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp|rsquo|lsquo|rdquo|ldquo|ndash|mdash);/gi, (m) => {
      return NAMED_HTML_ENTITIES[m.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}
