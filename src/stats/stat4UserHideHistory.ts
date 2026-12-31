import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  StatResult,
  StatSeverity,
} from './types';

export interface UserHideHistoryDetails {
  owner: string;
  searchUrl: string;
  otherHidesCount: number;
  scannedOtherHidesCount: number;
  totalHidesOnSite: number;
  medianLongevityDays: number | null;
  medianLongevityYears: number | null;
  countScore: number | null;
  longevityScore: number | null;
  status: 'ok' | 'requires_auth' | 'unavailable';
}

const cfg = envSettings.stats.userHideHistory;
const MS_PER_DAY = envSettings.stats.findIntervalAnomaly.msPerDay;

function toUtcMidnight(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatLongevity(days: number): string {
  const roundedDays = Math.round(days);
  if (roundedDays >= 365) {
    const years = days / 365.25;
    return `${years.toFixed(1)} ${years.toFixed(1) === '1.0' ? 'year' : 'years'} (${roundedDays.toLocaleString()} days)`;
  }
  return `${roundedDays.toLocaleString()} ${roundedDays === 1 ? 'day' : 'days'}`;
}

/**
 * Test 5: User Hide History.
 * Evaluates the cache owner's track record by resolving the CO's real username
 * from the "A cache by" profile link, scanning their other hides on
 * Geocaching.com (https://www.geocaching.com/play/results?hb=<owner>), and
 * scoring both the number of other hides and their median longevity (time since Placed).
 */
export function calculateUserHideHistory(
  _logs: GeocacheLog[],
  cache: GeocacheMetadata,
  referenceTimestamp: number,
): StatResult<UserHideHistoryDetails> {
  const history = cache.ownerHideHistory;
  const fallbackSearchUrl = `${envSettings.scraper.baseUrl}/play/results?hb=${encodeURIComponent(cache.owner)}`;

  if (!history || history.status !== 'ok') {
    const isAuthIssue = history?.status === 'requires_auth';
    const summary = isAuthIssue
      ? `Scanning ${cache.owner}'s other active hides requires a valid GEOCACHING_COOKIE login session.`
      : cache.source === 'gpx'
        ? `User hide history is not included in local GPX files. Look up ${cache.gcCode} live while logged in to scan ${cache.owner}'s other active hides.`
        : history?.error ||
          `Unable to scan ${cache.owner}'s other active hides from Geocaching.com right now.`;

    return {
      id: 'user-hide-history',
      order: 5,
      name: 'User Hide History',
      shortLabel: 'Owner History',
      primaryValue: 'N/A',
      primaryUnit: '',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary,
      linkUrl: history?.searchUrl || fallbackSearchUrl,
      linkLabel: `View ${cache.owner}'s hides`,
      metrics: [
        { label: 'Other Active Hides', value: '—' },
        { label: 'Median Longevity', value: '—' },
      ],
      details: {
        owner: cache.owner,
        searchUrl: history?.searchUrl || fallbackSearchUrl,
        otherHidesCount: 0,
        scannedOtherHidesCount: 0,
        totalHidesOnSite: 0,
        medianLongevityDays: null,
        medianLongevityYears: null,
        countScore: null,
        longevityScore: null,
        status: history?.status ?? 'unavailable',
      },
    };
  }

  const otherHides = history.hides.filter(
    (hide) => hide.gcCode.toUpperCase() !== cache.gcCode.toUpperCase(),
  );
  const otherHidesCount = Math.max(history.otherHidesCount, otherHides.length);

  if (otherHidesCount === 0) {
    const score = cfg.zeroOtherHidesScore;
    let severity: StatSeverity = 'risk';
    if (score >= cfg.healthyScoreThreshold) severity = 'healthy';
    else if (score >= cfg.cautionScoreThreshold) severity = 'caution';

    return {
      id: 'user-hide-history',
      order: 5,
      name: 'User Hide History',
      shortLabel: 'Owner History',
      primaryValue: '0',
      primaryUnit: 'other active hides',
      score,
      weight: cfg.weight,
      severity,
      summary: `The cache owner, ${history.owner}, has no other active hides currently listed on Geocaching.com, so there is no prior hide longevity record to evaluate.`,
      linkUrl: history.searchUrl,
      linkLabel: `View ${history.owner}'s hides`,
      metrics: [
        { label: 'Other Active Hides', value: '0' },
        { label: 'Median Longevity', value: '—' },
      ],
      details: {
        owner: history.owner,
        searchUrl: history.searchUrl,
        otherHidesCount: 0,
        scannedOtherHidesCount: 0,
        totalHidesOnSite: history.totalHidesOnSite,
        medianLongevityDays: null,
        medianLongevityYears: null,
        countScore: score,
        longevityScore: null,
        status: 'ok',
      },
    };
  }

  const todayMidnight = toUtcMidnight(referenceTimestamp);
  const longevities = otherHides
    .filter((hide): hide is typeof hide & { placedTimestamp: number } => hide.placedTimestamp !== null)
    .map((hide) => Math.max(0, (todayMidnight - toUtcMidnight(hide.placedTimestamp)) / MS_PER_DAY))
    .sort((a, b) => a - b);

  let medianLongevityDays: number | null = null;
  if (longevities.length > 0) {
    const mid = Math.floor(longevities.length / 2);
    medianLongevityDays =
      longevities.length % 2 === 0
        ? (longevities[mid - 1] + longevities[mid]) / 2
        : longevities[mid];
  }

  const countScore =
    cfg.countBaseScore +
    (100 - cfg.countBaseScore) * (1 - Math.exp(-otherHidesCount / cfg.countScaleHides));

  const longevityScore =
    medianLongevityDays !== null
      ? cfg.longevityBaseScore +
        (100 - cfg.longevityBaseScore) *
          (1 - Math.exp(-medianLongevityDays / cfg.longevityScaleDays))
      : null;

  const rawCombined =
    longevityScore !== null
      ? countScore * cfg.countWeight + longevityScore * cfg.longevityWeight
      : countScore;
  const score = Math.max(0, Math.min(100, Math.round(rawCombined)));

  let severity: StatSeverity = 'risk';
  if (score >= cfg.healthyScoreThreshold) {
    severity = 'healthy';
  } else if (score >= cfg.cautionScoreThreshold) {
    severity = 'caution';
  }

  const medianLongevityYears =
    medianLongevityDays !== null ? Math.round((medianLongevityDays / 365.25) * 10) / 10 : null;

  const longevityClause =
    medianLongevityDays !== null
      ? ` with a median longevity of ${formatLongevity(medianLongevityDays)}`
      : '';
  const sampleNote =
    otherHidesCount > otherHides.length && otherHides.length > 0
      ? ` (sampled from ${otherHides.length.toLocaleString()} hides)`
      : '';

  const summary = `The cache owner, ${history.owner}, has ${otherHidesCount.toLocaleString()} other active ${otherHidesCount === 1 ? 'hide' : 'hides'}${longevityClause}${sampleNote}.`;

  return {
    id: 'user-hide-history',
    order: 5,
    name: 'User Hide History',
    shortLabel: 'Owner History',
    primaryValue: otherHidesCount.toLocaleString(),
    primaryUnit: otherHidesCount === 1 ? 'other active hide' : 'other active hides',
    score,
    weight: cfg.weight,
    severity,
    summary,
    linkUrl: history.searchUrl,
    linkLabel: `View ${history.owner}'s hides`,
    metrics: [
      { label: 'Other Active Hides', value: otherHidesCount.toLocaleString() },
      {
        label: 'Median Longevity',
        value: medianLongevityDays !== null ? formatLongevity(medianLongevityDays) : '—',
      },
    ],
    details: {
      owner: history.owner,
      searchUrl: history.searchUrl,
      otherHidesCount,
      scannedOtherHidesCount: otherHides.length,
      totalHidesOnSite: history.totalHidesOnSite,
      medianLongevityDays,
      medianLongevityYears,
      countScore: Math.round(countScore),
      longevityScore: longevityScore !== null ? Math.round(longevityScore) : null,
      status: 'ok',
    },
  };
}
