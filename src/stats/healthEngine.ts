import { envSettings } from '../envSettings';
import { calculateDnfsSinceLastFind } from './stat1DnfsSinceLastFind';
import { calculateDnfsSinceMaintenance } from './stat2DnfsSinceMaintenance';
import { calculateFindIntervalAnomaly } from './stat3FindIntervalAnomaly';
import type {
  FindIntervalStatsDetails,
  GeocacheLog,
  GeocacheMetadata,
  HealthReport,
  HealthStatCalculator,
  StatSeverity,
} from './types';

/**
 * Modular registry of all health statistic calculators.
 *
 * To add a future statistic (Stat 4, Stat 5, ...):
 * 1. Create a new file in `src/stats/` implementing `HealthStatCalculator`.
 * 2. Append the calculator function to `HEALTH_STAT_CALCULATORS` below.
 * The composite Health Score and dashboard stat grid will pick it up automatically.
 */
export const HEALTH_STAT_CALCULATORS: HealthStatCalculator[] = [
  calculateDnfsSinceLastFind,
  calculateDnfsSinceMaintenance,
  calculateFindIntervalAnomaly,
];

export function evaluateGeocacheHealth(
  logs: GeocacheLog[],
  cache: GeocacheMetadata,
  referenceTimestamp: number = Date.now(),
): HealthReport {
  const stats = HEALTH_STAT_CALCULATORS.map((calculator) =>
    calculator(logs, cache, referenceTimestamp),
  ).sort((a, b) => a.order - b.order);

  const scoredStats = stats.filter(
    (s): s is typeof s & { score: number } => s.score !== null && s.weight > 0,
  );

  let overallScore: number | null = null;
  if (scoredStats.length > 0) {
    const totalWeight = scoredStats.reduce((sum, s) => sum + s.weight, 0);
    const weightedSum = scoredStats.reduce((sum, s) => sum + s.score * s.weight, 0);
    overallScore = Math.round(weightedSum / totalWeight);

    // Reflect disabled/archived status explicitly if listing is already flagged
    if (cache.isArchived) {
      overallScore = Math.min(overallScore, envSettings.healthScore.archivedScoreCap);
    } else if (cache.isDisabled) {
      overallScore = Math.min(overallScore, envSettings.healthScore.disabledScoreCap);
    }
  }

  let status: HealthReport['status'] = 'Insufficient Data';
  let severity: StatSeverity = 'neutral';
  let diagnosis = 'Not enough log entries to compute a reliable health score.';

  if (overallScore !== null) {
    if (cache.isArchived) {
      status = 'Critical';
      severity = 'risk';
      diagnosis = 'This listing is archived on Geocaching.com and is no longer active.';
    } else if (cache.isDisabled) {
      status = 'At Risk';
      severity = 'caution';
      diagnosis = 'This cache is currently temporarily disabled by its owner pending maintenance.';
    } else if (overallScore >= envSettings.healthScore.healthyThreshold) {
      status = 'Healthy';
      severity = 'healthy';
      diagnosis =
        'Recent finds are steady with low DNF activity. The container appears to be in place and ready to find.';
    } else if (overallScore >= envSettings.healthScore.watchThreshold) {
      status = 'Watch';
      severity = 'caution';
      diagnosis =
        'Minor warning signs detected in DNF activity or find cadence. Double-check recent logs and hints before heading out.';
    } else if (overallScore >= envSettings.healthScore.atRiskThreshold) {
      status = 'At Risk';
      severity = 'risk';
      diagnosis =
        'Elevated DNF activity or an unusually long silence since the last find indicates the cache may be missing or damaged.';
    } else {
      status = 'Critical';
      severity = 'risk';
      diagnosis =
        'Multiple distress signals strongly suggest this geocache is missing and likely needs owner maintenance.';
    }
  }

  const intervalStat = stats.find((s) => s.id === 'find-interval-zscore');
  const intervalDetails = intervalStat
    ? (intervalStat.details as unknown as FindIntervalStatsDetails)
    : null;

  return {
    overallScore,
    status,
    severity,
    diagnosis,
    stats,
    intervalDetails,
    evaluatedAt: referenceTimestamp,
  };
}
