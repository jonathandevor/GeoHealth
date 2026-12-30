import type { GeocacheMetadata, HealthReport, StatSeverity } from '../stats/types';

interface HealthScorePanelProps {
  cache: GeocacheMetadata;
  report: HealthReport;
}

function getSeverityTextClass(severity: StatSeverity): string {
  switch (severity) {
    case 'healthy':
      return 'text-[#15803D]';
    case 'caution':
      return 'text-[#B45309]';
    case 'risk':
      return 'text-[#B91C1C]';
    default:
      return 'text-[#525E58]';
  }
}

export function HealthScorePanel({ cache, report }: HealthScorePanelProps) {
  const severityTextClass = getSeverityTextClass(report.severity);
  const scoreValue = report.overallScore;

  const totalFound =
    cache.logTotals.find((t) => t.logTypeId === 2)?.count ??
    null;
  const totalDnf =
    cache.logTotals.find((t) => t.logTypeId === 3)?.count ??
    null;
  const totalMaint =
    cache.logTotals.find((t) => t.logTypeId === 46)?.count ??
    null;
  const totalAttention =
    cache.logTotals.find((t) => t.logTypeId === 45)?.count ??
    null;

  return (
    <section
      id="overview"
      className="bg-white border border-[#E1E4DF] rounded-lg overflow-hidden"
    >
      <div className="p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs font-medium text-[#5C6962]">
              Composite Health Score
            </p>
            <div className="flex flex-wrap items-baseline gap-x-6 sm:gap-x-8 gap-y-1">
              <span className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-[#141A17] tabular-nums leading-none">
                {scoreValue !== null ? `${scoreValue} %` : '—'}
              </span>
              <span className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${severityTextClass}`}>
                {report.status}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#46524C] pt-1">
              {report.diagnosis}
            </p>
          </div>
        </div>
      </div>

      {/* Hairline-separated lifetime totals row (zero pills, clean unboxed metadata) */}
      {(totalFound !== null || totalDnf !== null || totalMaint !== null) && (
        <div className="border-t border-[#E1E4DF] bg-[#FAFAF8] px-6 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-[#525E58]">
          <span className="font-medium text-[#2E3833]">
            Lifetime listing totals
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            {totalFound !== null && (
              <span>
                <strong className="font-semibold text-[#15803D]">{totalFound.toLocaleString()}</strong> Found
              </span>
            )}
            {totalDnf !== null && (
              <>
                <span aria-hidden="true" className="text-[#C5CAC4]">·</span>
                <span>
                  <strong className="font-semibold text-[#B91C1C]">{totalDnf.toLocaleString()}</strong> DNF
                </span>
              </>
            )}
            {totalMaint !== null && (
              <>
                <span aria-hidden="true" className="text-[#C5CAC4]">·</span>
                <span>
                  <strong className="font-semibold text-[#141A17]">{totalMaint.toLocaleString()}</strong> Maintenance
                </span>
              </>
            )}
            {totalAttention !== null && (
              <>
                <span aria-hidden="true" className="text-[#C5CAC4]">·</span>
                <span>
                  <strong className="font-semibold text-[#B45309]">{totalAttention.toLocaleString()}</strong> Attention
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
