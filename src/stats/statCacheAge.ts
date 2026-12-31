import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  StatResult,
  StatSeverity,
} from './types';

export interface CacheAgeDetails {
  ageDays: number | null;
  ageYears: number | null;
  referenceDate: string | null;
  dateSource: 'published_log' | 'hidden_date' | 'unknown';
}

const cfg = envSettings.stats.cacheAge;
const MS_PER_DAY = envSettings.stats.findIntervalAnomaly.msPerDay;

function toUtcMidnight(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Stat 3: Cache Age.
 * Measures the number of days elapsed since the cache was published
 * (using the Publish Listing log when available, falling back to the listing's Hidden/Placed date).
 */
export function calculateCacheAge(
  logs: GeocacheLog[],
  cache: GeocacheMetadata,
  referenceTimestamp: number,
): StatResult<CacheAgeDetails> {
  // Find the earliest Publish Listing log if present
  const publishedLogs = logs.filter((log) => log.category === 'published');
  let publishedLog: GeocacheLog | null = null;
  for (const log of publishedLogs) {
    if (!publishedLog || log.visitedTimestamp < publishedLog.visitedTimestamp) {
      publishedLog = log;
    }
  }

  let referenceDate: string | null = null;
  let referenceTs: number | null = null;
  let dateSource: CacheAgeDetails['dateSource'] = 'unknown';

  if (publishedLog) {
    referenceDate = publishedLog.visitedDate;
    referenceTs = publishedLog.visitedTimestamp;
    dateSource = 'published_log';
  } else if (cache.hiddenTimestamp !== null) {
    referenceDate = cache.hiddenDate;
    referenceTs = cache.hiddenTimestamp;
    dateSource = 'hidden_date';
  }

  if (referenceTs === null) {
    return {
      id: 'cache-age',
      order: 3,
      name: 'Cache Age',
      shortLabel: 'Cache Age',
      primaryValue: 'N/A',
      primaryUnit: '',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary: 'Publication date is not available for this geocache.',
      metrics: [{ label: 'Publication Date', value: 'Unknown' }],
      details: {
        ageDays: null,
        ageYears: null,
        referenceDate: null,
        dateSource: 'unknown',
      },
    };
  }

  const todayMidnight = toUtcMidnight(referenceTimestamp);
  const ageDays = Math.max(
    0,
    Math.round((todayMidnight - toUtcMidnight(referenceTs)) / MS_PER_DAY),
  );
  const ageYears = Math.round((ageDays / 365.25) * 10) / 10;

  const rawScore =
    cfg.baseScore + (100 - cfg.baseScore) * (1 - Math.exp(-ageDays / cfg.scaleDays));
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  let severity: StatSeverity = 'risk';
  if (score >= cfg.healthyScoreThreshold) {
    severity = 'healthy';
  } else if (score >= cfg.cautionScoreThreshold) {
    severity = 'caution';
  }

  const daysText = `${ageDays.toLocaleString()} ${ageDays === 1 ? 'day' : 'days'}`;
  const durationText =
    ageDays >= 365
      ? `${daysText} / ${ageYears.toFixed(1)} ${ageYears === 1 ? 'year' : 'years'} ago`
      : `${daysText} ago`;

  const summary =
    dateSource === 'published_log'
      ? `Published on ${referenceDate} (${durationText}).`
      : `Placed on ${referenceDate || 'listing date'} (${durationText}; Publish Listing log not in downloaded window).`;

  return {
    id: 'cache-age',
    order: 3,
    name: 'Cache Age',
    shortLabel: 'Cache Age',
    primaryValue: ageDays.toLocaleString(),
    primaryUnit: ageDays === 1 ? 'day' : 'days',
    score,
    weight: cfg.weight,
    severity,
    summary,
    metrics: [
      {
        label: dateSource === 'published_log' ? 'Published' : 'Placed',
        value: referenceDate || 'Unknown',
      },
      { label: 'Age', value: daysText },
    ],
    details: {
      ageDays,
      ageYears,
      referenceDate,
      dateSource,
    },
  };
}
