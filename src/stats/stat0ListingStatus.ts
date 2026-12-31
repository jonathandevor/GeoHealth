import { envSettings } from '../envSettings';
import type {
  GeocacheLog,
  GeocacheMetadata,
  StatResult,
  StatSeverity,
} from './types';

export interface ListingStatusDetails {
  isArchived: boolean;
  isDisabled: boolean;
  statusLabel: 'Active' | 'Archived' | 'Disabled';
}

const cfg = envSettings.stats.listingStatus;

/**
 * Stat 0: Listing Status Gate Check.
 * Checks whether the geocache is currently archived or temporarily disabled.
 * If archived or disabled, Test 0 fails (0%) and drops the Composite Health Score to 0%.
 */
export function calculateListingStatus(
  _logs: GeocacheLog[],
  cache: GeocacheMetadata,
  _referenceTimestamp: number,
): StatResult<ListingStatusDetails> {
  if (cache.isArchived) {
    return {
      id: 'listing-status',
      order: 0,
      name: 'Listing Status',
      shortLabel: 'Listing Status',
      primaryValue: 'Archived',
      primaryUnit: '',
      score: cfg.inactiveScore,
      weight: cfg.weight,
      severity: 'risk',
      summary:
        'This geocache is archived on Geocaching.com and is no longer active. Composite Health Score dropped to 0%.',
      metrics: [
        { label: 'Listing State', value: 'Archived' },
        { label: 'Composite Override', value: `${envSettings.healthScore.archivedScoreCap} %` },
      ],
      details: {
        isArchived: true,
        isDisabled: false,
        statusLabel: 'Archived',
      },
    };
  }

  if (cache.isDisabled) {
    return {
      id: 'listing-status',
      order: 0,
      name: 'Listing Status',
      shortLabel: 'Listing Status',
      primaryValue: 'Disabled',
      primaryUnit: '',
      score: cfg.inactiveScore,
      weight: cfg.weight,
      severity: 'risk',
      summary:
        'This geocache is currently temporarily disabled by its owner. Composite Health Score dropped to 0%.',
      metrics: [
        { label: 'Listing State', value: 'Temporarily Disabled' },
        { label: 'Composite Override', value: `${envSettings.healthScore.disabledScoreCap} %` },
      ],
      details: {
        isArchived: false,
        isDisabled: true,
        statusLabel: 'Disabled',
      },
    };
  }

  const severity: StatSeverity = 'healthy';
  return {
    id: 'listing-status',
    order: 0,
    name: 'Listing Status',
    shortLabel: 'Listing Status',
    primaryValue: 'Active',
    primaryUnit: '',
    score: cfg.activeScore,
    weight: cfg.weight,
    severity,
    summary: 'Cache listing is currently active (not archived or disabled).',
    metrics: [{ label: 'Listing State', value: 'Active' }],
    details: {
      isArchived: false,
      isDisabled: false,
      statusLabel: 'Active',
    },
  };
}
