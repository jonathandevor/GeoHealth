import { envSettings } from '../envSettings';
import type {
  FindIntervalPoint,
  FindIntervalStatsDetails,
  GeocacheLog,
  GeocacheMetadata,
  HistogramBin,
  StatResult,
  StatSeverity,
} from './types';

const cfg = envSettings.stats.findIntervalAnomaly;
const chartCfg = envSettings.ui.chart;

function toUtcMidnight(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function getEffectiveMaxBins(): number {
  return Math.max(
    chartCfg.minHistogramBins,
    Math.ceil(chartCfg.maxHistogramBins * chartCfg.HISTOGRAM_BINS_FACTOR),
  );
}

/**
 * Picks a clean, readable bin width (in days) for histogramming observed intervals.
 */
function pickNiceBinWidth(maxValue: number, sampleCount: number): number {
  const maxBins = getEffectiveMaxBins();
  const targetBins = Math.max(
    chartCfg.minHistogramBins,
    Math.min(maxBins, Math.ceil(chartCfg.HISTOGRAM_BINS_FACTOR * Math.sqrt(sampleCount))),
  );
  const rawStep = Math.max(maxValue, 1) / targetBins;
  const niceSteps = [0.5, 1, 2, 3, 4, 5, 7, 10, 14, 15, 20, 25, 30, 45, 60, 90, 120, 180, 365];
  for (const step of niceSteps) {
    if (step >= rawStep) return step;
  }
  return Math.ceil(rawStep / 50) * 50;
}

function buildIntervalHistogram(
  values: number[],
  lambdaPerDay: number,
  maxObserved: number,
): { bins: HistogramBin[]; binWidthDays: number } {
  const maxBins = getEffectiveMaxBins();
  const binWidthDays = pickNiceBinWidth(maxObserved, values.length);
  const binCount = Math.max(
    chartCfg.minHistogramBins,
    Math.min(maxBins, Math.ceil(Math.max(maxObserved, binWidthDays) / binWidthDays) + 1),
  );

  // If maxObserved slightly exceeds binCount * binWidthDays, bump binWidth so all points fit cleanly
  const effectiveBinWidth =
    maxObserved >= binCount * binWidthDays
      ? Math.ceil(maxObserved / Math.max(1, binCount - 1))
      : binWidthDays;

  const bins: HistogramBin[] = [];
  const n = values.length;

  for (let i = 0; i < binCount; i += 1) {
    const startDays = Math.round(i * effectiveBinWidth * 100) / 100;
    const endDays = Math.round((i + 1) * effectiveBinWidth * 100) / 100;
    const expectedCount =
      n * (Math.exp(-lambdaPerDay * startDays) - Math.exp(-lambdaPerDay * endDays));
    bins.push({
      startDays,
      endDays,
      count: 0,
      expectedCount,
    });
  }

  for (const val of values) {
    const idx = Math.min(binCount - 1, Math.floor(val / effectiveBinWidth));
    if (idx >= 0) {
      bins[idx].count += 1;
    }
  }

  return { bins, binWidthDays: effectiveBinWidth };
}

function formatProbabilityPercent(prob: number): string {
  const pct = prob * 100;
  if (pct >= 10) return pct.toFixed(1);
  if (pct >= 0.1) return pct.toFixed(2);
  if (pct > 0) return '< 0.1';
  return '0.0';
}

/**
 * Stat 3: Homogeneous Poisson Process Find-Interval Model.
 *
 * Fits an Exponential waiting-time distribution f(t) = λ·exp(-λt) via MLE
 * (λ = 1 / mean) exclusively to consecutive Find-to-Find intervals that do NOT
 * have a DNF logged between them.
 *
 * Computes the upper-tail survival probability P(T >= t_now) = exp(-λ · t_now)
 * that a healthy cache would go at least as long as the current silence since
 * the last find, and derives the Test 3 score (%) directly from that probability.
 */
export function calculateFindIntervalAnomaly(
  logs: GeocacheLog[],
  _cache: GeocacheMetadata,
  referenceTimestamp: number,
): StatResult<FindIntervalStatsDetails> {
  // Sort ALL logs chronologically oldest -> newest so we accurately detect DNFs between finds
  const chronologicalLogs = [...logs].sort((a, b) => {
    if (a.visitedTimestamp !== b.visitedTimestamp) {
      return a.visitedTimestamp - b.visitedTimestamp;
    }
    return Number(a.id) - Number(b.id);
  });

  let lastFind: GeocacheLog | null = null;
  let sawDnfSinceLastFind = false;
  let findCount = 0;
  let excludedDnfIntervalCount = 0;
  const cleanIntervals: FindIntervalPoint[] = [];

  for (const log of chronologicalLogs) {
    if (log.category === 'dnf') {
      if (lastFind !== null) {
        sawDnfSinceLastFind = true;
      }
      continue;
    }

    if (log.category === 'found') {
      findCount += 1;
      if (lastFind !== null) {
        const rawDays = (log.visitedTimestamp - lastFind.visitedTimestamp) / cfg.msPerDay;
        const intervalDays = Math.max(0, Math.round(rawDays * 10) / 10);
        if (!sawDnfSinceLastFind) {
          cleanIntervals.push({
            index: cleanIntervals.length + 1,
            fromDate: lastFind.visitedDate,
            toDate: log.visitedDate,
            fromTimestamp: lastFind.visitedTimestamp,
            toTimestamp: log.visitedTimestamp,
            finderName: log.userName,
            intervalDays,
          });
        } else {
          excludedDnfIntervalCount += 1;
        }
      }
      lastFind = log;
      sawDnfSinceLastFind = false;
    }
  }

  const todayMidnight = toUtcMidnight(referenceTimestamp);

  if (!lastFind) {
    return {
      id: 'find-interval-zscore',
      order: 4,
      name: 'Probability of Duration Since Last Find',
      shortLabel: 'Poisson Survival',
      primaryValue: 'N/A',
      primaryUnit: '',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary: 'No Find logs are available to fit a Poisson waiting-time model.',
      metrics: [
        { label: 'Rate λ', value: '—' },
        { label: 'Mean 1/λ', value: '—' },
        { label: 'Clean Intervals', value: '0' },
      ],
      details: {
        intervals: [],
        cleanIntervalCount: 0,
        excludedDnfIntervalCount: 0,
        lambdaPerDay: null,
        meanDays: null,
        medianDays: null,
        minDays: null,
        maxDays: null,
        daysSinceLastFind: null,
        lastFindDate: null,
        tailProbability: null,
        histogram: [],
        binWidthDays: null,
        findCount: 0,
        sampleSizeWarning: `At least ${cfg.minIntervalsForFit} clean (DNF-free) find intervals are required to fit the Poisson model.`,
      },
    };
  }

  const daysSinceLastFind = Math.max(
    0,
    Math.round(((todayMidnight - lastFind.visitedTimestamp) / cfg.msPerDay) * 10) / 10,
  );

  if (cleanIntervals.length < cfg.minIntervalsForFit) {
    return {
      id: 'find-interval-zscore',
      order: 4,
      name: 'Probability of Duration Since Last Find',
      shortLabel: 'Poisson Survival',
      primaryValue: 'N/A',
      primaryUnit: '',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary: `Only ${cleanIntervals.length} clean find-to-find ${cleanIntervals.length === 1 ? 'interval' : 'intervals'} without an intervening DNF (${excludedDnfIntervalCount} excluded). At least ${cfg.minIntervalsForFit} clean intervals are needed to fit the Poisson model.`,
      metrics: [
        { label: 'Since Last Find', value: `${daysSinceLastFind.toFixed(1)} d` },
        {
          label: 'Clean Intervals',
          value: `${cleanIntervals.length} (${excludedDnfIntervalCount} DNF-excl.)`,
        },
      ],
      details: {
        intervals: cleanIntervals,
        cleanIntervalCount: cleanIntervals.length,
        excludedDnfIntervalCount,
        lambdaPerDay: null,
        meanDays: null,
        medianDays: null,
        minDays: null,
        maxDays: null,
        daysSinceLastFind,
        lastFindDate: lastFind.visitedDate,
        tailProbability: null,
        histogram: [],
        binWidthDays: null,
        findCount,
        sampleSizeWarning: `Need at least ${cfg.minIntervalsForFit} clean DNF-free find intervals to fit the Poisson process.`,
      },
    };
  }

  const values = cleanIntervals.map((pt) => pt.intervalDays);
  const sumDays = values.reduce((acc, val) => acc + val, 0);
  const rawMeanDays = sumDays / values.length;
  const meanDays = Math.max(cfg.minMeanDaysFloor, rawMeanDays);
  const lambdaPerDay = 1 / meanDays;

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianDays =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const minDays = sorted[0];
  const maxDays = sorted[sorted.length - 1];

  // Homogeneous Poisson survival probability: P(T >= t_now) = exp(-lambda * t_now)
  const tailProbability = Math.exp(-lambdaPerDay * daysSinceLastFind);

  // Test score (%) derived directly from P(T >= t_now)
  const score = Math.max(
    0,
    Math.min(100, Math.round(Math.pow(tailProbability, cfg.scoreExponent) * 100)),
  );

  let severity: StatSeverity = 'risk';
  if (score >= cfg.healthyScoreThreshold) {
    severity = 'healthy';
  } else if (score >= cfg.cautionScoreThreshold) {
    severity = 'caution';
  }

  const { bins: histogram, binWidthDays } = buildIntervalHistogram(
    values,
    lambdaPerDay,
    maxDays,
  );

  const sampleSizeWarning =
    cleanIntervals.length < cfg.minIntervalsForHighConfidence
      ? `Fitted on ${cleanIntervals.length} clean intervals (${excludedDnfIntervalCount} DNF-interrupted excluded). More logs will tighten the Poisson rate estimate.`
      : null;

  const probText = formatProbabilityPercent(tailProbability);
  const primaryValue = probText.startsWith('<') ? probText : probText;
  const primaryUnit = '%';

  const wholeDaysSinceLastFind = Math.round(daysSinceLastFind);
  const daysWord = wholeDaysSinceLastFind === 1 ? 'day' : 'days';
  const summary = `Fitted Poisson rate λ = ${lambdaPerDay.toFixed(4)} finds/day across ${cleanIntervals.length} DNF-free intervals. So far ${wholeDaysSinceLastFind} ${daysWord} passed since the last find, so there is a P(T ≥ t) = ${probText}% probability of this happening naturally.`;

  return {
    id: 'find-interval-zscore',
    order: 4,
    name: 'Probability of Duration Since Last Find',
    shortLabel: 'Poisson Survival',
    primaryValue,
    primaryUnit,
    score,
    weight: cfg.weight,
    severity,
    summary,
    metrics: [
      {
        label: 'Rate λ (MLE)',
        value: `${lambdaPerDay.toFixed(4)} /day`,
      },
      {
        label: 'Mean Interval (1/λ)',
        value: `${meanDays.toFixed(1)} days`,
      },
      {
        label: 'P(T ≥ t_now)',
        value: `${probText}%`,
      },
      {
        label: 'Clean Intervals',
        value: `${cleanIntervals.length} (${excludedDnfIntervalCount} excl.)`,
      },
    ],
    details: {
      intervals: cleanIntervals,
      cleanIntervalCount: cleanIntervals.length,
      excludedDnfIntervalCount,
      lambdaPerDay,
      meanDays,
      medianDays,
      minDays,
      maxDays,
      daysSinceLastFind,
      lastFindDate: lastFind.visitedDate,
      tailProbability,
      histogram,
      binWidthDays,
      findCount,
      sampleSizeWarning,
    },
  };
}
