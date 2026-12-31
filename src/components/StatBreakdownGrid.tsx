import { ExternalLink } from 'lucide-react';
import { FindIntervalChart } from './FindIntervalChart';
import type {
  FindIntervalStatsDetails,
  StatResult,
  StatSeverity,
} from '../stats/types';

interface StatBreakdownGridProps {
  stats: StatResult[];
  intervalDetails: FindIntervalStatsDetails | null;
}

function getSeverityMeta(severity: StatSeverity): {
  label: string;
  colorClass: string;
  barClass: string;
} {
  switch (severity) {
    case 'healthy':
      return {
        label: 'Nominal',
        colorClass: 'text-[#15803D]',
        barClass: 'bg-[#15803D]',
      };
    case 'caution':
      return {
        label: 'Watch',
        colorClass: 'text-[#B45309]',
        barClass: 'bg-[#B45309]',
      };
    case 'risk':
      return {
        label: 'Elevated Risk',
        colorClass: 'text-[#B91C1C]',
        barClass: 'bg-[#B91C1C]',
      };
    default:
      return {
        label: 'Limited Data',
        colorClass: 'text-[#6B7770]',
        barClass: 'bg-[#9CA5A0]',
      };
  }
}

export function StatBreakdownGrid({ stats, intervalDetails }: StatBreakdownGridProps) {
  return (
    <section
      id="statistics"
      className="bg-white border border-[#E1E4DF] rounded-lg overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-[#E1E4DF] flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#141A17]">
            Health Tests
          </h2>
          <p className="text-xs text-[#5C6962] mt-0.5">
            Each test runs in its own module in sequence and contributes to the overall health score
          </p>
        </div>
        <span className="font-mono text-xs text-[#6B7770] tabular-nums whitespace-nowrap">
          {stats.length} tests
        </span>
      </div>

      {/* Sequential vertical stack — tests placed in order one after the other */}
      <div className="divide-y divide-[#E1E4DF]">
        {stats.map((stat) => {
          const meta = getSeverityMeta(stat.severity);
          const weightPercent = Math.round(stat.weight * 100);
          const isIntervalStat = stat.id === 'find-interval-zscore' && intervalDetails !== null;

          return (
            <article key={stat.id} className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] gap-6 items-start">
                {/* Left: Test order, title, primary result, and diagnostic summary */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1D4ED8] tabular-nums leading-none">
                      Test {stat.order}
                    </span>
                    <div className="flex items-center gap-x-2 text-xs">
                      <span className="font-mono text-[#6B7770] tabular-nums">
                        {weightPercent > 0 ? `${weightPercent}% weight` : 'Gate check'}
                      </span>
                      <span aria-hidden="true" className="text-[#C5CAC4]">·</span>
                      <span className={`font-medium ${meta.colorClass}`}>
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="font-display text-lg font-semibold text-[#141A17]">
                      {stat.name}
                    </h3>
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-2xl font-semibold tracking-tight text-[#141A17] tabular-nums">
                        {stat.primaryValue}
                      </span>
                      {stat.primaryUnit && (
                        <span className="font-sans text-sm font-medium text-[#5C6962] whitespace-nowrap">
                          {stat.primaryUnit}
                        </span>
                      )}
                    </div>
                  </div>

                  {stat.summary && (
                    <p className="mt-2 text-sm leading-relaxed text-[#46524C]">
                      {stat.summary}
                    </p>
                  )}
                  {stat.linkUrl && (
                    <a
                      href={stat.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#166534] hover:text-[#14532D] hover:underline"
                    >
                      {stat.linkLabel || 'View details'}
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {/* Right: Test score gauge */}
                <div className="md:pl-6 md:border-l border-[#ECEEE9]">
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-[#6B7770]">Test Score</span>
                      <span className="font-semibold text-[#141A17]">
                        {stat.score !== null ? `${stat.score} %` : 'Excluded'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-[#ECEEE9] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                        style={{
                          width: `${stat.score !== null ? Math.max(4, stat.score) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Embed Test 3's Find Interval Distribution plot directly within Test 3 */}
              {isIntervalStat && intervalDetails && (
                <FindIntervalChart
                  details={intervalDetails}
                  severity={stat.severity}
                  embedded
                />
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
