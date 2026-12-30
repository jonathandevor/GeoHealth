import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  GeocachePayload,
  LogCategory,
  LogTotalSummary,
} from '../stats/types';

function classifyGpxLogType(typeText: string): { id: number; category: LogCategory } {
  const lower = typeText.trim().toLowerCase();
  if (lower === 'found it' || lower === 'attended' || lower === 'webcam photo taken') {
    return { id: 2, category: 'found' };
  }
  if (lower.includes("didn't find") || lower.includes('did not find')) {
    return { id: 3, category: 'dnf' };
  }
  if (
    lower.includes('owner maintenance') ||
    lower.includes('enable listing') ||
    lower.includes('update coordinates')
  ) {
    return { id: 46, category: 'maintenance' };
  }
  if (lower.includes('publish listing')) {
    return { id: 24, category: 'published' };
  }
  if (
    lower.includes('needs maintenance') ||
    lower.includes('owner attention') ||
    lower.includes('needs archived')
  ) {
    return { id: 45, category: 'attention' };
  }
  if (lower.includes('disable') || lower.includes('archive')) {
    return { id: 22, category: 'disabled' };
  }
  if (lower.includes('write note')) {
    return { id: 4, category: 'note' };
  }
  return { id: 0, category: 'other' };
}

function getTagText(parent: Element | Document, localName: string): string {
  const byNs = parent.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0 && byNs[0].textContent) {
    return byNs[0].textContent.trim();
  }
  const direct = parent.getElementsByTagName(localName);
  if (direct.length > 0 && direct[0].textContent) {
    return direct[0].textContent.trim();
  }
  return '';
}

function parseIsoDateToUtcMidnight(raw: string): { iso: string; timestamp: number } | null {
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  if (Number.isNaN(timestamp)) return null;
  return {
    iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timestamp,
  };
}

/**
 * Parses a standard Geocaching.com / Groundspeak GPX file in-browser safely using DOMParser.
 */
export function parseGeocachingGpx(xmlContent: string): GeocachePayload {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlContent, 'text/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('The uploaded file is not valid XML/GPX. Please export a standard Geocaching GPX file.');
  }

  const wpts = doc.getElementsByTagNameNS('*', 'wpt');
  const wpt = wpts.length > 0 ? wpts[0] : doc.getElementsByTagName('wpt')[0];
  if (!wpt) {
    throw new Error('No geocache waypoint (<wpt>) was found in this GPX file.');
  }

  const gcCode = getTagText(wpt, 'name').toUpperCase();
  if (!envSettings.lookup.gcCodePattern.test(gcCode)) {
    throw new Error(`Invalid or missing GC code in GPX file ("${gcCode || 'empty'}").`);
  }

  const cacheNode =
    wpt.getElementsByTagNameNS('*', 'cache')[0] || wpt.getElementsByTagName('cache')[0];

  const cacheName =
    (cacheNode ? getTagText(cacheNode, 'name') : '') ||
    getTagText(wpt, 'urlname') ||
    getTagText(wpt, 'desc') ||
    gcCode;
  const owner = cacheNode ? getTagText(cacheNode, 'placed_by') || getTagText(cacheNode, 'owner') : 'Unknown';
  const cacheType = cacheNode ? getTagText(cacheNode, 'type') || 'Geocache' : 'Geocache';
  const container = cacheNode ? getTagText(cacheNode, 'container') || null : null;
  const difficulty = cacheNode ? getTagText(cacheNode, 'difficulty') || null : null;
  const terrain = cacheNode ? getTagText(cacheNode, 'terrain') || null : null;
  const state = cacheNode ? getTagText(cacheNode, 'state') : '';
  const country = cacheNode ? getTagText(cacheNode, 'country') : '';
  const location = [state, country].filter(Boolean).join(', ');
  const hiddenRaw = getTagText(wpt, 'time');
  const hiddenParsed = parseIsoDateToUtcMidnight(hiddenRaw);

  const isArchived = cacheNode?.getAttribute('archived')?.toLowerCase() === 'true';
  const isDisabled = cacheNode?.getAttribute('available')?.toLowerCase() === 'false' && !isArchived;

  const logNodes = wpt.getElementsByTagNameNS('*', 'log');
  const logs: GeocacheLog[] = [];
  const totalMap = new Map<string, LogTotalSummary>();

  for (let i = 0; i < logNodes.length; i += 1) {
    const node = logNodes[i];
    const logId = node.getAttribute('id') || `gpx-${i + 1}`;
    const rawDate = getTagText(node, 'date');
    const parsedDate = parseIsoDateToUtcMidnight(rawDate);
    const logType = getTagText(node, 'type') || 'Log';
    const finder = getTagText(node, 'finder') || 'Anonymous';
    const text = getTagText(node, 'text');
    const { id: logTypeId, category } = classifyGpxLogType(logType);

    logs.push({
      id: logId,
      logTypeId,
      logType,
      category,
      visitedDate: parsedDate?.iso || rawDate || 'Unknown',
      visitedTimestamp: parsedDate?.timestamp ?? Date.now(),
      userName: finder,
      userFindCount: null, // Standard GPX files do not include finder total find counts
      text,
      isOwnerLog: owner.toLowerCase() === finder.toLowerCase(),
    });

    const key = `${logTypeId}:${logType}`;
    const existing = totalMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      totalMap.set(key, { logTypeId, logTypeName: logType, count: 1 });
    }
  }

  logs.sort((a, b) => {
    if (b.visitedTimestamp !== a.visitedTimestamp) {
      return b.visitedTimestamp - a.visitedTimestamp;
    }
    return Number(b.id) - Number(a.id);
  });

  const cache: GeocacheMetadata = {
    gcCode,
    name: cacheName,
    cacheType,
    owner: owner || 'Unknown',
    location,
    hiddenDate: hiddenParsed?.iso ?? null,
    hiddenTimestamp: hiddenParsed?.timestamp ?? null,
    difficulty,
    terrain,
    size: container,
    isPremiumOnly: false,
    isDisabled,
    isArchived,
    url: `${envSettings.scraper.baseUrl}/geocache/${encodeURIComponent(gcCode)}`,
    source: 'gpx',
    totalLogsOnSite: logs.length,
    fetchedLogsCount: logs.length,
    isTruncatedByPublicLimit: false,
    logTotals: Array.from(totalMap.values()).sort((a, b) => b.count - a.count),
  };

  return {
    cache,
    logs,
    scrapedAt: new Date().toISOString(),
  };
}
