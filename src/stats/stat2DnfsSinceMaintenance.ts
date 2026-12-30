import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  StatResult,
  StatSeverity,
} from './types';

export interface DnfsSinceMaintenanceDetails {
  dnfCount: number;
  findsSinceAnchor: number;
  dnfRatePercent: number | null;
  anchorType: 'maintenance' | 'publication' | 'log-window';
  anchorDate: string | null;
  anchorLabel: string;
}

const cfg = envSettings.stats.dnfsSinceMaintenance;

/**
 * Stat 2: Number of DNF logs since the last Owner Maintenance log (or Publication).
 * Captures chronic hide deterioration even when occasional finds interrupt a DNF streak.
 */
export function calculateDnfsSinceMaintenance(
  logs: GeocacheLog[],
  cache: GeocacheMetadata,
  _referenceTimestamp: number,
): StatResult<DnfsSinceMaintenanceDetails> {
  if (logs.length === 0) {
    return {
      id: 'dnfs-since-maintenance',
      order: 2,
      name: 'DNFs Since Last Maintenance',
      shortLabel: 'Post-Maintenance DNFs',
      primaryValue: '—',
      primaryUnit: 'DNF rate',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary: 'No logs are available to measure DNFs since maintenance or publication.',
      metrics: [
        { label: 'Reference Anchor', value: cache.hiddenDate ? `Hidden ${cache.hiddenDate}` : 'Unknown' },
        { label: 'DNF Rate', value: '—' },
      ],
      details: {
        dnfCount: 0,
        findsSinceAnchor: 0,
        dnfRatePercent: null,
        anchorType: 'log-window',
        anchorDate: cache.hiddenDate,
        anchorLabel: 'Publication',
      },
    };
  }

  let dnfCount = 0;
  let findsSinceAnchor = 0;
  let anchorType: 'maintenance' | 'publication' | 'log-window' = 'log-window';
  let anchorDate: string | null = cache.hiddenDate;
  let anchorLabel = cache.hiddenDate ? `Published ${cache.hiddenDate}` : 'Publication';

  // Logs are sorted newest -> oldest
  for (const log of logs) {
    if (log.category === 'maintenance') {
      anchorType = 'maintenance';
      anchorDate = log.visitedDate;
      anchorLabel = `${log.logType} (${log.visitedDate})`;
      break;
    }
    if (log.category === 'published') {
      anchorType = 'publication';
      anchorDate = log.visitedDate;
      anchorLabel = `Published (${log.visitedDate})`;
      break;
    }
    if (log.category === 'dnf') {
      dnfCount += 1;
    } else if (log.category === 'found') {
      findsSinceAnchor += 1;
    }
  }

  if (anchorType === 'log-window') {
    if (cache.isTruncatedByPublicLimit) {
      anchorLabel = `Last ${logs.length} logs (no maint. in window)`;
    } else if (cache.hiddenDate) {
      anchorType = 'publication';
      anchorDate = cache.hiddenDate;
      anchorLabel = `Publication (${cache.hiddenDate})`;
    } else {
      anchorLabel = 'Start of log history';
    }
  }

  const attempts = dnfCount + findsSinceAnchor;
  const dnfRate = attempts > 0 ? dnfCount / attempts : null;
  const dnfRatePercent = dnfRate !== null ? Math.round(dnfRate * 1000) / 10 : null;

  let score = 100;
  if (dnfCount === 0) {
    score = 100;
  } else if (dnfCount === 1) {
    score =
      dnfRate !== null && dnfRate < cfg.singleDnfLowRateThreshold
        ? cfg.singleDnfLowRateScore
        : cfg.singleDnfHighRateScore;
  } else if (dnfCount === 2) {
    score =
      dnfRate !== null && dnfRate < cfg.doubleDnfLowRateThreshold
        ? cfg.doubleDnfLowRateScore
        : cfg.doubleDnfHighRateScore;
  } else if (dnfCount <= cfg.moderateDnfMaxCount) {
    score =
      dnfRate !== null && dnfRate < cfg.moderateDnfLowRateThreshold
        ? cfg.moderateDnfLowRateScore
        : Math.max(
            cfg.moderateDnfFloorScore,
            Math.round(
              cfg.moderateDnfBaseScore -
                dnfCount * cfg.moderateDnfCountPenalty -
                (dnfRate ?? 0) * cfg.moderateDnfRatePenalty,
            ),
          );
  } else {
    score = Math.max(
      0,
      Math.round(
        cfg.highDnfBaseScore -
          dnfCount * cfg.highDnfCountPenalty -
          (dnfRate ?? 0) * cfg.highDnfRatePenalty,
      ),
    );
  }

  let severity: StatSeverity = 'healthy';
  if (score < cfg.riskScoreThreshold) {
    severity = 'risk';
  } else if (score < cfg.cautionScoreThreshold) {
    severity = 'caution';
  }

  const scopeText =
    anchorType === 'maintenance'
      ? `since owner maintenance on ${anchorDate}`
      : anchorType === 'publication'
        ? anchorDate
          ? `since publication on ${anchorDate} (no owner maintenance).`
          : 'since publication (no owner maintenance).'
        : `across the ${logs.length} downloaded logs (no owner maintenance in window).`;

  const summary = `${dnfCount} ${dnfCount === 1 ? 'DNF' : 'DNFs'} and ${findsSinceAnchor} ${findsSinceAnchor === 1 ? 'find' : 'finds'} recorded ${scopeText}`;

  const primaryValue = dnfRatePercent !== null ? `${dnfRatePercent}%` : '—';

  return {
    id: 'dnfs-since-maintenance',
    order: 2,
    name: 'DNFs Since Last Maintenance',
    shortLabel: 'Post-Maintenance DNFs',
    primaryValue,
    primaryUnit: 'DNF rate',
    score,
    weight: cfg.weight,
    severity,
    summary,
    metrics: [
      {
        label: 'Anchor Event',
        value: anchorLabel,
      },
      {
        label: 'DNF Ratio Since Anchor',
        value:
          dnfRatePercent !== null
            ? `${dnfRatePercent.toFixed(1)}% (${dnfCount}/${attempts})`
            : '—',
      },
    ],
    details: {
      dnfCount,
      findsSinceAnchor,
      dnfRatePercent,
      anchorType,
      anchorDate,
      anchorLabel,
    },
  };
}
