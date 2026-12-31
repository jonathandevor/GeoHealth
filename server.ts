import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { envSettings } from './src/envSettings.ts';
import type {
  AuthStatusPayload,
  GeocacheLog,
  GeocacheMetadata,
  GeocachePayload,
  LogCategory,
  LogTotalSummary,
} from './src/stats/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || envSettings.scraper.defaultPort;
const GC_CODE_REGEX = envSettings.lookup.gcCodePattern;
const MAX_LOGBOOK_PAGES = envSettings.scraper.maxLogbookPages;
const LOGS_PER_PAGE = envSettings.scraper.logsPerPage;
const LOGBOOK_BATCH_SIZE = envSettings.scraper.logbookBatchSize;
const REQUEST_TIMEOUT_MS = envSettings.scraper.requestTimeoutMs;
const GEOCACHING_BASE_URL = envSettings.scraper.baseUrl;
const BROWSER_USER_AGENT = envSettings.scraper.browserUserAgent;

interface RawLogbookEntry {
  LogID: number;
  LogTypeID: number;
  LogType: string;
  LogText?: string;
  Visited?: string;
  Created?: string;
  UserName?: string;
  GeocacheFindCount?: number;
}

interface RawLogbookResponse {
  status?: string;
  data?: RawLogbookEntry[];
  pageInfo?: {
    idx: number;
    size: number;
    totalRows: number;
    totalPages: number;
    rows: number;
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripHtmlToPlainText(html: string): string {
  if (!html) return '';
  const withLineBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withLineBreaks)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function classifyLogType(logTypeId: number, logTypeName: string): LogCategory {
  const lower = (logTypeName || '').toLowerCase();
  if (logTypeId === 2 || logTypeId === 10 || logTypeId === 11 || lower === 'found it' || lower === 'attended') {
    return 'found';
  }
  if (logTypeId === 3 || lower.includes("didn't find") || lower.includes('did not find')) {
    return 'dnf';
  }
  if (
    logTypeId === 46 ||
    logTypeId === 23 ||
    logTypeId === 47 ||
    lower.includes('owner maintenance') ||
    lower.includes('enable listing')
  ) {
    return 'maintenance';
  }
  if (logTypeId === 24 || lower.includes('publish listing')) {
    return 'published';
  }
  if (
    logTypeId === 45 ||
    logTypeId === 7 ||
    lower.includes('owner attention') ||
    lower.includes('needs maintenance') ||
    lower.includes('needs archived')
  ) {
    return 'attention';
  }
  if (
    logTypeId === 22 ||
    logTypeId === 5 ||
    logTypeId === 6 ||
    lower.includes('disable') ||
    lower.includes('archive')
  ) {
    return 'disabled';
  }
  if (logTypeId === 4 || lower.includes('write note')) {
    return 'note';
  }
  return 'other';
}

function parseGeocachingDate(
  raw?: string | null,
  preferredFormat?: string | null,
): { iso: string; timestamp: number } | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // ISO format YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const ts = Date.UTC(year, month - 1, day);
      if (!Number.isNaN(ts)) {
        return {
          iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          timestamp: ts,
        };
      }
    }
  }

  // Numeric slash or dot date: disambiguate DD/MM/YYYY vs MM/DD/YYYY using account dateFormat
  const sepMatch = cleaned.match(/^(\d{1,2})([/.])(\d{1,2})\2(\d{4})/);
  if (sepMatch) {
    const first = Number(sepMatch[1]);
    const sep = sepMatch[2];
    const second = Number(sepMatch[3]);
    const year = Number(sepMatch[4]);

    const fmt = (preferredFormat || '').toLowerCase();
    const prefersDayFirst =
      sep === '.' ||
      fmt.startsWith('d') ||
      (first > 12 && second <= 12);

    const day = prefersDayFirst ? first : second;
    const month = prefersDayFirst ? second : first;

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const ts = Date.UTC(year, month - 1, day);
      if (!Number.isNaN(ts)) {
        return {
          iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          timestamp: ts,
        };
      }
    }
  }

  // Fallback Date.parse (handles "30 Dec 2026", "Dec 30, 2026", etc.)
  const parsed = Date.parse(cleaned);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return {
      iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      timestamp: Date.UTC(year, month - 1, day),
    };
  }
  return null;
}

interface InternalAuthCheckResult extends AuthStatusPayload {
  dateFormat: string | null;
}

function getNormalizedCookieHeader(): string | null {
  const raw = (process.env.GEOCACHING_COOKIE || '').replace(/[\r\n]/g, '').trim();
  if (!raw) return null;
  // Strip accidental surrounding quotes from secret values
  const unwrapped =
    (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
      ? raw.slice(1, -1).trim()
      : raw;
  if (!unwrapped) return null;
  return unwrapped.includes('=') ? unwrapped : `gspkauth=${unwrapped}`;
}

async function checkGeocachingAuthStatus(): Promise<InternalAuthCheckResult> {
  const cookieHeader = getNormalizedCookieHeader();
  if (!cookieHeader) {
    return {
      hasCookie: false,
      loggedIn: false,
      status: 'missing',
      username: null,
      error: null,
      dateFormat: null,
    };
  }

  try {
    const paramsUrl = `${GEOCACHING_BASE_URL}/play/serverparameters/params`;
    const res = await fetch(paramsUrl, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: cookieHeader,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        hasCookie: true,
        loggedIn: false,
        status: 'error',
        username: null,
        error: `GEOCACHING_COOKIE is configured, but Geocaching.com returned HTTP ${res.status} while verifying the session.`,
        dateFormat: null,
      };
    }

    const scriptBody = await res.text();
    const jsonMatch = scriptBody.match(/var\s+serverParameters\s*=\s*(\{[\s\S]*?\})\s*;?\s*$/);
    if (!jsonMatch?.[1]) {
      return {
        hasCookie: true,
        loggedIn: false,
        status: 'error',
        username: null,
        error:
          'GEOCACHING_COOKIE is configured, but the Geocaching.com session check returned an unexpected response.',
        dateFormat: null,
      };
    }

    const parsed = JSON.parse(jsonMatch[1]) as {
      'user:info'?: {
        username?: string | null;
        isLoggedIn?: boolean;
        dateFormat?: string | null;
      };
    };

    const userInfo = parsed['user:info'];
    if (userInfo?.isLoggedIn === true) {
      return {
        hasCookie: true,
        loggedIn: true,
        status: 'valid',
        username: typeof userInfo.username === 'string' && userInfo.username ? userInfo.username : null,
        error: null,
        dateFormat: typeof userInfo.dateFormat === 'string' ? userInfo.dateFormat : null,
      };
    }

    return {
      hasCookie: true,
      loggedIn: false,
      status: 'invalid',
      username: null,
      error:
        'The GEOCACHING_COOKIE secret is set, but Geocaching.com rejected it as invalid or expired. Please copy a fresh gspkauth cookie value from your browser and update the secret.',
      dateFormat: null,
    };
  } catch {
    return {
      hasCookie: true,
      loggedIn: false,
      status: 'error',
      username: null,
      error:
        'The GEOCACHING_COOKIE secret is set, but Geocaching.com could not be reached to verify your login session.',
      dateFormat: null,
    };
  }
}

function parseLogTotals(html: string): LogTotalSummary[] {
  const match = html.match(/window\.logTotals\s*=\s*JSON\.parse\(\s*'([^']*)'\s*\)/);
  if (!match?.[1]) return [];
  try {
    // Unescape JS single-quoted string literal safely
    const unescaped = match[1]
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
    const parsed = JSON.parse(unescaped) as Array<{
      logTypeID?: number;
      logTypeName?: string;
      count?: number;
    }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => typeof item.count === 'number' && typeof item.logTypeName === 'string')
      .map((item) => ({
        logTypeId: Number(item.logTypeID ?? 0),
        logTypeName: String(item.logTypeName),
        count: Number(item.count),
      }));
  } catch {
    return [];
  }
}

function extractTitleDetails(titleText: string, gcCode: string) {
  // Example: "GC932C9 #11 Rabensteinrunde - Hundekot verboten! (Traditional Cache) in Salzburg, Austria created by TheLosts"
  const cleanTitle = decodeHtmlEntities(titleText).replace(/\s+/g, ' ').trim();
  const withoutCode = cleanTitle.startsWith(gcCode)
    ? cleanTitle.slice(gcCode.length).trim()
    : cleanTitle;

  const fullMatch = withoutCode.match(
    /^(.*?)\s*\(([^()]+)\)\s+in\s+(.*?)\s+created by\s+(.+)$/i,
  );
  if (fullMatch) {
    return {
      name: fullMatch[1].trim(),
      cacheType: fullMatch[2].trim(),
      location: fullMatch[3].trim(),
      owner: fullMatch[4].trim(),
    };
  }

  return {
    name: withoutCode || gcCode,
    cacheType: 'Geocache',
    location: '',
    owner: '',
  };
}

function mapCacheTypeId(id: number | null): string | null {
  switch (id) {
    case 2:
      return 'Traditional Cache';
    case 3:
      return 'Multi-cache';
    case 4:
      return 'Virtual Cache';
    case 5:
      return 'Letterbox Hybrid';
    case 6:
      return 'Event Cache';
    case 8:
      return 'Mystery Cache';
    case 11:
      return 'Webcam Cache';
    case 137:
      return 'EarthCache';
    case 1858:
      return 'Wherigo Cache';
    default:
      return null;
  }
}

async function fetchGeocacheData(gcCode: string): Promise<GeocachePayload> {
  const canonicalLookupUrl = `${GEOCACHING_BASE_URL}/geocache/${encodeURIComponent(gcCode)}`;
  const cookieHeader = getNormalizedCookieHeader();
  const authCheck = cookieHeader ? await checkGeocachingAuthStatus() : null;
  const isAuthenticated = Boolean(authCheck?.loggedIn);
  const accountDateFormat = authCheck?.dateFormat ?? null;

  const baseHeaders: Record<string, string> = {
    'User-Agent': BROWSER_USER_AGENT,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  if (cookieHeader && isAuthenticated) {
    baseHeaders.Cookie = cookieHeader;
  }

  const pageResponse = await fetch(canonicalLookupUrl, {
    headers: baseHeaders,
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (pageResponse.status === 404) {
    const err = new Error(`Geocache "${gcCode}" was not found on Geocaching.com.`);
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }

  if (!pageResponse.ok) {
    const err = new Error(
      `Geocaching.com returned HTTP ${pageResponse.status} while looking up ${gcCode}.`,
    );
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const html = await pageResponse.text();
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1].trim() : '';

  if (
    rawTitle.toUpperCase() === 'DNF' ||
    html.includes('Geocache is Unpublished') ||
    html.includes('404 - File or directory not found')
  ) {
    const err = new Error(`Geocache "${gcCode}" does not exist or is unpublished.`);
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }

  const isPremiumOnly =
    /window\.isCachePMO\s*=\s*['"]Yes['"]/i.test(html) ||
    html.includes('Premium Member Only Cache');

  const titleInfo = extractTitleDetails(rawTitle, gcCode);

  const cacheNameMatch = html.match(/id="ctl00_ContentBody_CacheName"[^>]*>([\s\S]*?)<\/span>/i);
  const ownerMatch = html.match(/id="ctl00_ContentBody_mcd1"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
  const hiddenRawMatch = html.match(/id="ctl00_ContentBody_mcd2"[^>]*>([\s\S]*?)<\/div>/i);
  const diffMatch = html.match(/id="ctl00_ContentBody_uxLegendScale"[\s\S]*?alt="([^"]+)"/i);
  const terrMatch = html.match(/id="ctl00_ContentBody_Localize12"[\s\S]*?alt="([^"]+)"/i);
  const sizeMatch = html.match(/alt="Size:\s*([^"]+)"/i);
  const cacheTypeIdMatch = html.match(/window\.cacheTypeId\s*=\s*(\d+)/i);

  const name = cacheNameMatch
    ? stripHtmlToPlainText(cacheNameMatch[1])
    : titleInfo.name || gcCode;
  const owner = ownerMatch ? stripHtmlToPlainText(ownerMatch[1]) : titleInfo.owner || 'Unknown';
  const cacheTypeId = cacheTypeIdMatch ? Number(cacheTypeIdMatch[1]) : null;
  const cacheType = titleInfo.cacheType || mapCacheTypeId(cacheTypeId) || 'Geocache';

  const hiddenText = hiddenRawMatch ? stripHtmlToPlainText(hiddenRawMatch[1]) : '';
  const hiddenDatePart = hiddenText.replace(/^Hidden\s*:\s*/i, '').trim();
  const parsedHidden = parseGeocachingDate(hiddenDatePart, accountDateFormat);

  const isDisabled =
    /This cache is temporarily unavailable/i.test(html) ||
    /Temporarily Disabled/i.test(html);
  const isArchived = /This cache has been archived/i.test(html);

  const logTotals = parseLogTotals(html);
  const totalFromSummary = logTotals.reduce((sum, item) => sum + item.count, 0);

  // Extract userToken for logbook pagination
  const userTokenMatch = html.match(/userToken\s*=\s*['"]([^'"]+)['"]/);
  const userToken = userTokenMatch?.[1] || null;

  const rawLogs: RawLogbookEntry[] = [];
  let totalLogsOnSite = totalFromSummary;

  if (userToken) {
    const logbookHeaders: Record<string, string> = {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: pageResponse.url || canonicalLookupUrl,
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (cookieHeader && isAuthenticated) {
      logbookHeaders.Cookie = cookieHeader;
    }

    const fetchPage = async (idx: number): Promise<RawLogbookResponse | null> => {
      const lbUrl = new URL(`${GEOCACHING_BASE_URL}/seek/geocache.logbook`);
      lbUrl.searchParams.set('tkn', userToken);
      lbUrl.searchParams.set('idx', String(idx));
      lbUrl.searchParams.set('num', String(LOGS_PER_PAGE));
      lbUrl.searchParams.set('sp', 'false');
      lbUrl.searchParams.set('sf', 'false');
      lbUrl.searchParams.set('decrypt', 'false');

      const lbRes = await fetch(lbUrl.toString(), {
        headers: logbookHeaders,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!lbRes.ok) return null;
      return (await lbRes.json()) as RawLogbookResponse;
    };

    const firstPage = await fetchPage(1);
    if (firstPage?.data && Array.isArray(firstPage.data)) {
      rawLogs.push(...firstPage.data);
      const totalPages = Math.min(firstPage.pageInfo?.totalPages ?? 1, MAX_LOGBOOK_PAGES);
      if (firstPage.pageInfo?.totalRows && firstPage.pageInfo.totalRows > totalLogsOnSite) {
        totalLogsOnSite = firstPage.pageInfo.totalRows;
      }

      // Fetch remaining pages in small parallel batches when available
      for (let page = 2; page <= totalPages; page += LOGBOOK_BATCH_SIZE) {
        const batchIndices: number[] = [];
        for (let b = page; b < page + LOGBOOK_BATCH_SIZE && b <= totalPages; b++) {
          batchIndices.push(b);
        }
        const batchResults = await Promise.all(batchIndices.map((p) => fetchPage(p)));
        let sawEmpty = false;
        for (const pageResult of batchResults) {
          if (pageResult?.data && pageResult.data.length > 0) {
            rawLogs.push(...pageResult.data);
          } else {
            sawEmpty = true;
          }
        }
        if (sawEmpty) break;
      }
    }
  }

  // Deduplicate by LogID and normalize
  const seenIds = new Set<string>();
  const normalizedLogs: GeocacheLog[] = [];

  for (const entry of rawLogs) {
    const id = String(entry.LogID);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const parsedDate = parseGeocachingDate(entry.Visited || entry.Created, accountDateFormat);
    const fallbackTimestamp = Date.now();
    const visitedDate = parsedDate?.iso || entry.Visited || 'Unknown';
    const visitedTimestamp = parsedDate?.timestamp ?? fallbackTimestamp;

    normalizedLogs.push({
      id,
      logTypeId: Number(entry.LogTypeID ?? 0),
      logType: entry.LogType || 'Log',
      category: classifyLogType(Number(entry.LogTypeID ?? 0), entry.LogType || ''),
      visitedDate,
      visitedTimestamp,
      userName: entry.UserName || 'Anonymous',
      userFindCount:
        typeof entry.GeocacheFindCount === 'number' ? entry.GeocacheFindCount : null,
      text: stripHtmlToPlainText(entry.LogText || ''),
      isOwnerLog: Boolean(
        owner &&
          entry.UserName &&
          entry.UserName.toLowerCase() === owner.toLowerCase(),
      ),
    });
  }

  // Sort newest first; preserve original order (by numeric LogID descending) on same day
  normalizedLogs.sort((a, b) => {
    if (b.visitedTimestamp !== a.visitedTimestamp) {
      return b.visitedTimestamp - a.visitedTimestamp;
    }
    return Number(b.id) - Number(a.id);
  });

  if (totalLogsOnSite < normalizedLogs.length) {
    totalLogsOnSite = normalizedLogs.length;
  }

  const cache: GeocacheMetadata = {
    gcCode,
    name,
    cacheType,
    owner,
    location: titleInfo.location || '',
    hiddenDate: parsedHidden?.iso || (hiddenDatePart || null),
    hiddenTimestamp: parsedHidden?.timestamp ?? null,
    difficulty: diffMatch ? diffMatch[1].replace(/\s*out of 5/i, '').trim() : null,
    terrain: terrMatch ? terrMatch[1].replace(/\s*out of 5/i, '').trim() : null,
    size: sizeMatch ? sizeMatch[1].trim() : null,
    isPremiumOnly,
    isDisabled,
    isArchived,
    url: `${GEOCACHING_BASE_URL}/geocache/${encodeURIComponent(gcCode)}`,
    source: 'live',
    authenticated: isAuthenticated,
    totalLogsOnSite,
    fetchedLogsCount: normalizedLogs.length,
    isTruncatedByPublicLimit: !isAuthenticated && totalLogsOnSite > normalizedLogs.length,
    logTotals,
  };

  return {
    cache,
    logs: normalizedLogs,
    scrapedAt: new Date().toISOString(),
  };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: envSettings.scraper.jsonBodyLimit }));

  app.get('/api/auth-status', async (_req, res) => {
    const result = await checkGeocachingAuthStatus();
    const payload: AuthStatusPayload = {
      hasCookie: result.hasCookie,
      loggedIn: result.loggedIn,
      status: result.status,
      username: result.username,
      error: result.error,
    };
    res.json(payload);
  });

  app.get('/api/geocache/:gcCode', async (req, res) => {
    const rawCode = typeof req.params.gcCode === 'string' ? req.params.gcCode.trim() : '';
    const normalizedCode = rawCode.toUpperCase();

    if (!GC_CODE_REGEX.test(normalizedCode)) {
      res.status(400).json({
        error: `Invalid GC code format. GC codes start with "GC" followed by 1 to 7 letters or numbers (for example, ${envSettings.lookup.exampleGcCode}). Please check the code and try again.`,
        code: 'INVALID_GC_FORMAT',
      });
      return;
    }

    try {
      const payload = await fetchGeocacheData(normalizedCode);
      res.json(payload);
    } catch (error) {
      const err = error as Error & { statusCode?: number; name?: string };
      if (err.statusCode === 404) {
        res.status(404).json({
          error:
            err.message ||
            `Could not find geocache "${normalizedCode}". Please verify the GC code and try again.`,
          code: 'CACHE_NOT_FOUND',
        });
        return;
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        res.status(504).json({
          error: 'Timed out while contacting Geocaching.com. Please try again in a moment.',
          code: 'UPSTREAM_TIMEOUT',
        });
        return;
      }
      console.error('[geocache-lookup-error]', normalizedCode, err.message);
      res.status(502).json({
        error:
          'Unable to download logs from Geocaching.com right now. Please double-check the GC code and try again.',
        code: 'UPSTREAM_ERROR',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
      },
      appType: 'spa',
    });

    // Serve a WebSocket-free @vite/client stub while keeping updateStyle/removeStyle intact for dev CSS loading
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GeoHealthScore server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer();
