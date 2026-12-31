export type LogCategory =
  | 'found'
  | 'dnf'
  | 'maintenance'
  | 'published'
  | 'attention'
  | 'disabled'
  | 'note'
  | 'other';

export interface GeocacheLog {
  id: string;
  logTypeId: number;
  logType: string;
  category: LogCategory;
  visitedDate: string; // Display date (e.g. "2026-12-30")
  visitedTimestamp: number; // UTC midnight ms for accurate day-interval math
  userName: string;
  userFindCount: number | null;
  text: string;
  isOwnerLog?: boolean;
}

export interface LogTotalSummary {
  logTypeId: number;
  logTypeName: string;
  count: number;
}

export interface OwnerHideItem {
  gcCode: string;
  name: string;
  placedDate: string | null; // ISO YYYY-MM-DD
  placedTimestamp: number | null; // UTC midnight ms
  isDisabled: boolean;
  isArchived: boolean;
}

export interface OwnerHideHistory {
  owner: string;
  searchUrl: string;
  status: 'ok' | 'requires_auth' | 'unavailable';
  totalHidesOnSite: number;
  otherHidesCount: number;
  hides: OwnerHideItem[];
  error?: string | null;
}

export interface GeocacheMetadata {
  gcCode: string;
  name: string;
  cacheType: string;
  owner: string;
  location: string;
  hiddenDate: string | null;
  hiddenTimestamp: number | null;
  difficulty: string | null;
  terrain: string | null;
  size: string | null;
  isPremiumOnly: boolean;
  isDisabled: boolean;
  isArchived: boolean;
  url: string;
  source: 'live' | 'gpx';
  authenticated?: boolean;
  totalLogsOnSite: number;
  fetchedLogsCount: number;
  isTruncatedByPublicLimit: boolean;
  logTotals: LogTotalSummary[];
  ownerHideHistory?: OwnerHideHistory | null;
}

export interface AuthStatusPayload {
  hasCookie: boolean;
  loggedIn: boolean;
  status: 'valid' | 'invalid' | 'missing' | 'error';
  username: string | null;
  error: string | null;
}

export interface GeocachePayload {
  cache: GeocacheMetadata;
  logs: GeocacheLog[];
  scrapedAt: string;
}

export type StatSeverity = 'healthy' | 'caution' | 'risk' | 'neutral';

export interface FindIntervalPoint {
  index: number;
  fromDate: string;
  toDate: string;
  fromTimestamp: number;
  toTimestamp: number;
  finderName: string;
  intervalDays: number;
}

export interface HistogramBin {
  startDays: number;
  endDays: number;
  count: number;
  expectedCount: number;
}

export interface FindIntervalStatsDetails {
  intervals: FindIntervalPoint[];
  cleanIntervalCount: number;
  excludedDnfIntervalCount: number;
  lambdaPerDay: number | null;
  meanDays: number | null;
  medianDays: number | null;
  minDays: number | null;
  maxDays: number | null;
  daysSinceLastFind: number | null;
  lastFindDate: string | null;
  tailProbability: number | null; // P(T >= daysSinceLastFind) = exp(-lambda * t)
  histogram: HistogramBin[];
  binWidthDays: number | null;
  findCount: number;
  sampleSizeWarning: string | null;
}

export interface StatMetricDetail {
  label: string;
  value: string;
}

export interface StatResult<TDetails = unknown> {
  id: string;
  order: number;
  name: string;
  shortLabel: string;
  primaryValue: string;
  primaryUnit: string;
  score: number | null; // 0-100, or null if insufficient data
  weight: number;
  severity: StatSeverity;
  summary: string;
  linkUrl?: string;
  linkLabel?: string;
  metrics: StatMetricDetail[];
  details: TDetails;
}

export type HealthStatCalculator = (
  logs: GeocacheLog[],
  cache: GeocacheMetadata,
  referenceTimestamp: number,
) => StatResult;

export interface HealthReport {
  overallScore: number | null;
  status: 'Healthy' | 'Watch' | 'At Risk' | 'Critical' | 'Insufficient Data';
  severity: StatSeverity;
  diagnosis: string;
  stats: StatResult[];
  intervalDetails: FindIntervalStatsDetails | null;
  evaluatedAt: number;
}
