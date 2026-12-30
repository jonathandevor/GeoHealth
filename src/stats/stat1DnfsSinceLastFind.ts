import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  StatResult,
  StatSeverity,
} from './types';

export interface DnfsSinceLastFindDetails {
  dnfCount: number;
  hasAnyFind: boolean;
  lastFindDate: string | null;
  daysSinceLastFind: number | null;
  lastFinderName: string | null;
  experiencedDnfCount: number;
  maintenanceAfterDnfs: boolean;
}

const cfg = envSettings.stats.dnfsSinceLastFind;
const MS_PER_DAY = envSettings.stats.findIntervalAnomaly.msPerDay;

function toUtcMidnight(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Stat 1: Number of DNF ("Didn't find it") logs since the most recent Find.
 * Consecutive recent DNFs are the strongest immediate signal that a container is missing.
 */
export function calculateDnfsSinceLastFind(
  logs: GeocacheLog[],
  _cache: GeocacheMetadata,
  referenceTimestamp: number,
): StatResult<DnfsSinceLastFindDetails> {
  if (logs.length === 0) {
    return {
      id: 'dnfs-since-last-find',
      order: 1,
      name: 'DNFs Since Last Find',
      shortLabel: 'Recent DNF Streak',
      primaryValue: '—',
      primaryUnit: 'DNFs',
      score: null,
      weight: cfg.weight,
      severity: 'neutral',
      summary: 'No logs are available to evaluate recent DNF streaks.',
      metrics: [
        { label: 'Last Find', value: 'None in logs' },
        {
          label: `Experienced DNFs (${cfg.experiencedFinderMinFinds.toLocaleString()}+ finds)`,
          value: '0',
        },
      ],
      details: {
        dnfCount: 0,
        hasAnyFind: false,
        lastFindDate: null,
        daysSinceLastFind: null,
        lastFinderName: null,
        experiencedDnfCount: 0,
        maintenanceAfterDnfs: false,
      },
    };
  }

  let dnfCount = 0;
  let experiencedDnfCount = 0;
  let lastFind: GeocacheLog | null = null;
  let seenMaintenanceBeforeFirstDnf = false;
  let seenAnyDnf = false;

  // Logs are sorted newest -> oldest
  for (const log of logs) {
    if (log.category === 'found') {
      lastFind = log;
      break;
    }
    if (log.category === 'maintenance' && !seenAnyDnf) {
      seenMaintenanceBeforeFirstDnf = true;
    }
    if (log.category === 'dnf') {
      seenAnyDnf = true;
      dnfCount += 1;
      if (log.userFindCount !== null && log.userFindCount >= cfg.experiencedFinderMinFinds) {
        experiencedDnfCount += 1;
      }
    }
  }

  const daysSinceLastFind = lastFind
    ? Math.max(
        0,
        Math.round(
          (toUtcMidnight(referenceTimestamp) - toUtcMidnight(lastFind.visitedTimestamp)) /
            MS_PER_DAY,
        ),
      )
    : null;
  const daysAgoText =
    daysSinceLastFind !== null
      ? `${daysSinceLastFind} ${daysSinceLastFind === 1 ? 'day' : 'days'} ago`
      : '';

  const baseScores = cfg.baseScoresByDnfCount;
  let score = dnfCount < baseScores.length ? baseScores[dnfCount] : 0;

  if (experiencedDnfCount > 0 && dnfCount > 0 && !seenMaintenanceBeforeFirstDnf) {
    score = Math.max(
      0,
      score -
        Math.min(
          cfg.experiencedDnfMaxPenalty,
          experiencedDnfCount * cfg.experiencedDnfPenaltyPerLog,
        ),
    );
  }
  if (seenMaintenanceBeforeFirstDnf && dnfCount > 0) {
    score = Math.min(cfg.postDnfMaintenanceCap, score + cfg.postDnfMaintenanceBonus);
  }

  let severity: StatSeverity = 'healthy';
  if (score < cfg.riskScoreThreshold) {
    severity = 'risk';
  } else if (score < cfg.cautionScoreThreshold) {
    severity = 'caution';
  }

  let summary: string;
  if (dnfCount === 0 && lastFind) {
    summary = `Last found on ${lastFind.visitedDate} (${daysAgoText}).`;
  } else if (dnfCount === 0 && !lastFind) {
    summary = 'No DNFs found in the downloaded log window, though no Find log is present yet.';
  } else if (seenMaintenanceBeforeFirstDnf) {
    summary = lastFind
      ? `${dnfCount} ${dnfCount === 1 ? 'DNF' : 'DNFs'} logged since the last find on ${lastFind.visitedDate} (${daysAgoText}), followed by owner maintenance.`
      : `${dnfCount} ${dnfCount === 1 ? 'DNF' : 'DNFs'} logged since the last find, followed by owner maintenance.`;
  } else if (lastFind) {
    summary = `${dnfCount} consecutive ${dnfCount === 1 ? 'DNF' : 'DNFs'} since the last find on ${lastFind.visitedDate} (${daysAgoText})${experiencedDnfCount > 0 ? ` (${experiencedDnfCount} by cachers with ${cfg.experiencedFinderMinFinds.toLocaleString()}+ finds)` : ''}.`;
  } else {
    summary = `${dnfCount} ${dnfCount === 1 ? 'DNF' : 'DNFs'} logged with no preceding Find in the available log history.`;
  }

  return {
    id: 'dnfs-since-last-find',
    order: 1,
    name: 'DNFs Since Last Find',
    shortLabel: 'Recent DNF Streak',
    primaryValue: String(dnfCount),
    primaryUnit: dnfCount === 1 ? 'DNF' : 'DNFs',
    score,
    weight: cfg.weight,
    severity,
    summary,
    metrics: [
      {
        label: 'Most Recent Find',
        value: lastFind ? `${lastFind.visitedDate}` : 'Not in window',
      },
      {
        label: `Experienced DNFs (${cfg.experiencedFinderMinFinds.toLocaleString()}+)`,
        value: String(experiencedDnfCount),
      },
    ],
    details: {
      dnfCount,
      hasAnyFind: Boolean(lastFind),
      lastFindDate: lastFind?.visitedDate ?? null,
      daysSinceLastFind,
      lastFinderName: lastFind?.userName ?? null,
      experiencedDnfCount,
      maintenanceAfterDnfs: seenMaintenanceBeforeFirstDnf,
    },
  };
}
