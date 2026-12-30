import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  ChevronDown,
  ChevronUp,
  FileText,
  Flag,
  Frown,
  Info,
  ListFilter,
  MessageSquare,
  Search,
  Smile,
  Upload,
  Wrench,
} from 'lucide-react';
import { envSettings } from '../envSettings';
import type {
  AuthStatusPayload,
  GeocacheLog,
  GeocacheMetadata,
  LogCategory,
} from '../stats/types';

interface LogbookPanelProps {
  cache: GeocacheMetadata | null;
  logs: GeocacheLog[];
  isLoading: boolean;
  authStatus: AuthStatusPayload | null;
  isCheckingAuth: boolean;
  onTriggerGpxUpload: () => void;
}

type LogFilter = 'all' | 'found' | 'dnf' | 'maintenance' | 'attention';

function getCategoryAccent(category: LogCategory): {
  labelColor: string;
  markerColor: string;
} {
  switch (category) {
    case 'found':
      return { labelColor: 'text-[#15803D]', markerColor: 'bg-[#15803D]' };
    case 'dnf':
      return { labelColor: 'text-[#B91C1C]', markerColor: 'bg-[#B91C1C]' };
    case 'maintenance':
    case 'published':
      return { labelColor: 'text-[#1D4ED8]', markerColor: 'bg-[#1D4ED8]' };
    case 'attention':
    case 'disabled':
      return { labelColor: 'text-[#B45309]', markerColor: 'bg-[#B45309]' };
    default:
      return { labelColor: 'text-[#525E58]', markerColor: 'bg-[#8A948E]' };
  }
}

function LogTypeIcon({
  category,
  className = 'w-4 h-4 shrink-0',
}: {
  category: LogCategory;
  className?: string;
}) {
  switch (category) {
    case 'found':
      return <Smile className={`${className} text-[#15803D]`} aria-hidden="true" />;
    case 'dnf':
      return <Frown className={`${className} text-[#B91C1C]`} aria-hidden="true" />;
    case 'maintenance':
      return <Wrench className={`${className} text-[#1D4ED8]`} aria-hidden="true" />;
    case 'published':
      return <Flag className={`${className} text-[#1D4ED8]`} aria-hidden="true" />;
    case 'attention':
      return <AlertTriangle className={`${className} text-[#B45309]`} aria-hidden="true" />;
    case 'disabled':
      return <Ban className={`${className} text-[#B45309]`} aria-hidden="true" />;
    case 'note':
      return <MessageSquare className={`${className} text-[#525E58]`} aria-hidden="true" />;
    default:
      return <FileText className={`${className} text-[#525E58]`} aria-hidden="true" />;
  }
}

export function LogbookPanel({
  cache,
  logs,
  isLoading,
  authStatus,
  isCheckingAuth,
  onTriggerGpxUpload,
}: LogbookPanelProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showAuthInfo, setShowAuthInfo] = useState(false);

  const counts = useMemo(() => {
    let found = 0;
    let dnf = 0;
    let maintenance = 0;
    let attention = 0;
    for (const log of logs) {
      if (log.category === 'found') found += 1;
      else if (log.category === 'dnf') dnf += 1;
      else if (log.category === 'attention') attention += 1;
      else if (
        log.category === 'maintenance' ||
        log.category === 'published' ||
        log.category === 'disabled'
      ) {
        maintenance += 1;
      }
    }
    return { all: logs.length, found, dnf, maintenance, attention };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (filter === 'found' && log.category !== 'found') return false;
      if (filter === 'dnf' && log.category !== 'dnf') return false;
      if (filter === 'attention' && log.category !== 'attention') return false;
      if (
        filter === 'maintenance' &&
        log.category !== 'maintenance' &&
        log.category !== 'published' &&
        log.category !== 'disabled'
      ) {
        return false;
      }
      if (q) {
        const hay = `${log.userName} ${log.logType} ${log.text} ${log.visitedDate}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, filter, query]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isGpxImport = cache?.source === 'gpx';
  const isLoggedIn = Boolean(authStatus?.loggedIn);
  const hasCookieError = Boolean(authStatus?.hasCookie && !authStatus.loggedIn && authStatus.error);

  return (
    <aside
      aria-label="Geocache Logbook"
      className="bg-white border border-[#E1E4DF] rounded-lg flex flex-col lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#E1E4DF] shrink-0">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[#141A17]">
            Logbook
          </h2>
          {cache && (
            <span className="font-mono text-xs text-[#5C6962] tabular-nums whitespace-nowrap">
              {cache.fetchedLogsCount.toLocaleString()}
              {cache.totalLogsOnSite > cache.fetchedLogsCount
                ? ` / ${cache.totalLogsOnSite.toLocaleString()}`
                : ''}{' '}
              logs
            </span>
          )}
        </div>

        {/* Login status row + interactive info button */}
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#5C6962]">
          <div className="flex items-center gap-1.5 min-w-0">
            {isGpxImport ? (
              <span>
                Status:{' '}
                <strong className="font-medium text-[#141A17]">
                  GPX file (local)
                </strong>
              </span>
            ) : isCheckingAuth ? (
              <span>
                Status:{' '}
                <strong className="font-medium text-[#5C6962]">
                  Checking...
                </strong>
              </span>
            ) : isLoggedIn ? (
              <span className="font-semibold text-[#15803D]">
                Status: Logged in
              </span>
            ) : (
              <span>
                Status:{' '}
                <strong className="font-medium text-[#141A17]">
                  Not logged in
                </strong>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAuthInfo((prev) => !prev)}
              aria-expanded={showAuthInfo}
              aria-label="Information about Geocaching.com login access"
              title="About Geocaching.com login and log limits"
              className="inline-flex items-center justify-center p-1 -m-0.5 rounded text-[#5C6962] hover:text-[#141A17] hover:bg-[#F2F3F0] transition-colors cursor-pointer shrink-0"
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {!isGpxImport && !isCheckingAuth && (
            <span className="font-mono text-[11px] text-[#76827B] truncate">
              {isLoggedIn
                ? authStatus?.username || 'Authenticated'
                : 'Anonymous'}
            </span>
          )}
        </div>

        {/* Error banner when GEOCACHING_COOKIE is present but invalid/expired */}
        {!isGpxImport && !isCheckingAuth && hasCookieError && authStatus?.error && (
          <div
            role="alert"
            className="mt-2.5 p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs leading-relaxed text-[#991B1B] flex items-start gap-2"
          >
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#B91C1C]" aria-hidden="true" />
            <span>{authStatus.error}</span>
          </div>
        )}

        {showAuthInfo && (
          <div
            role="note"
            className="mt-2.5 p-3 rounded-md bg-[#F6F6F3] border border-[#E1E4DF] text-xs leading-relaxed text-[#46524C] space-y-1.5"
          >
            <p>
              When accessing Geocaching.com anonymously, without a cookie, the site only shows the{' '}
              <strong className="font-semibold text-[#141A17]">
                {envSettings.scraper.publicLogLimit} most recent logs
              </strong>
              .
            </p>
            <p className="text-[11px] text-[#5C6962]">
              {isLoggedIn
                ? 'Your server-side GEOCACHING_COOKIE secret is valid, allowing full multi-page log downloads.'
                : 'Configure a valid GEOCACHING_COOKIE secret on the server for full live log downloads, or load a GPX file with '}
              {!isLoggedIn && (
                <>
                  <button
                    type="button"
                    onClick={onTriggerGpxUpload}
                    className="font-medium text-[#166534] hover:underline cursor-pointer"
                  >
                    Import GPX
                  </button>
                  .
                </>
              )}
            </p>
          </div>
        )}

        {/* Interactive segmented filter buttons with stacked counts */}
        <div className="mt-3 flex items-stretch gap-1 p-1 bg-[#F2F3F0] rounded-md">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-label={`Show all logs (${counts.all})`}
            title={`All logs (${counts.all})`}
            className={`flex-auto px-1.5 py-1.5 rounded transition-colors flex flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer ${
              filter === 'all'
                ? 'bg-white text-[#141A17] shadow-xs'
                : 'text-[#5C6962] hover:text-[#141A17]'
            }`}
          >
            <span className="text-[11px] font-medium leading-tight">All</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums leading-tight">
              <ListFilter className="w-3 h-3 shrink-0 text-[#525E58]" aria-hidden="true" />
              {counts.all}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('found')}
            aria-label={`Filter Found logs (${counts.found})`}
            title={`Found it (${counts.found})`}
            className={`flex-auto px-1.5 py-1.5 rounded transition-colors flex flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer ${
              filter === 'found'
                ? 'bg-white text-[#141A17] shadow-xs'
                : 'text-[#5C6962] hover:text-[#141A17]'
            }`}
          >
            <span className="text-[11px] font-medium leading-tight">Found</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums leading-tight">
              <Smile className="w-3 h-3 shrink-0 text-[#15803D]" aria-hidden="true" />
              {counts.found}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('dnf')}
            aria-label={`Filter DNF logs (${counts.dnf})`}
            title={`Didn't find it (${counts.dnf})`}
            className={`flex-auto px-1.5 py-1.5 rounded transition-colors flex flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer ${
              filter === 'dnf'
                ? 'bg-white text-[#141A17] shadow-xs'
                : 'text-[#5C6962] hover:text-[#141A17]'
            }`}
          >
            <span className="text-[11px] font-medium leading-tight">DNF</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums leading-tight">
              <Frown className="w-3 h-3 shrink-0 text-[#B91C1C]" aria-hidden="true" />
              {counts.dnf}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('maintenance')}
            aria-label={`Filter Maintenance logs (${counts.maintenance})`}
            title={`Maintenance & status logs (${counts.maintenance})`}
            className={`flex-auto px-1.5 py-1.5 rounded transition-colors flex flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer ${
              filter === 'maintenance'
                ? 'bg-white text-[#141A17] shadow-xs'
                : 'text-[#5C6962] hover:text-[#141A17]'
            }`}
          >
            <span className="text-[11px] font-medium leading-tight">Maintenance</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums leading-tight">
              <Wrench className="w-3 h-3 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              {counts.maintenance}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('attention')}
            aria-label={`Filter Attention logs (${counts.attention})`}
            title={`Owner attention & needs maintenance (${counts.attention})`}
            className={`flex-auto px-1.5 py-1.5 rounded transition-colors flex flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer ${
              filter === 'attention'
                ? 'bg-white text-[#141A17] shadow-xs'
                : 'text-[#5C6962] hover:text-[#141A17]'
            }`}
          >
            <span className="text-[11px] font-medium leading-tight">Attention</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums leading-tight">
              <AlertTriangle className="w-3 h-3 shrink-0 text-[#B45309]" aria-hidden="true" />
              {counts.attention}
            </span>
          </button>
        </div>

        {/* Search input */}
        <div className="mt-2.5 relative">
          <Search
            className="w-3.5 h-3.5 text-[#76827B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by username or log text..."
            aria-label="Filter logs by username or text"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAFAF8] border border-[#E1E4DF] rounded-md text-[#141A17] placeholder:text-[#86918B] focus:outline-none focus:border-[#166534] transition-colors"
          />
        </div>
      </div>

      {/* Scroll-down log list */}
      <div className="flex-1 overflow-y-auto logbook-scroll divide-y divide-[#ECEEE9] min-h-[320px]">
        {isLoading ? (
          <div className="p-5 space-y-4">
            {Array.from({ length: envSettings.ui.loadingSkeletonRows }).map((_, idx) => (
              <div key={idx} className="space-y-2 animate-pulse">
                <div className="flex justify-between">
                  <div className="h-3.5 w-24 bg-[#ECEEE9] rounded" />
                  <div className="h-3.5 w-20 bg-[#ECEEE9] rounded" />
                </div>
                <div className="h-4 w-44 bg-[#ECEEE9] rounded" />
                <div className="h-3 w-full bg-[#F2F3F0] rounded" />
              </div>
            ))}
          </div>
        ) : !cache ? (
          <div className="p-8 text-center text-sm text-[#6B7770]">
            Enter a GC code to download and inspect its logbook here.
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7770]">
            {logs.length === 0
              ? 'No logs were returned for this geocache.'
              : 'No logs match the current filter.'}
          </div>
        ) : (
          filteredLogs.map((log) => {
            const accent = getCategoryAccent(log.category);
            const isExpanded = Boolean(expandedIds[log.id]);
            const hasLongText = log.text.length > envSettings.ui.logPreviewCharLimit;

            return (
              <article
                key={log.id}
                className="px-5 py-3.5 hover:bg-[#FAFAF8] transition-colors"
              >
                {/* Row 1: Log Type Icon + Label + Date */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`inline-flex items-center gap-1.5 font-semibold ${accent.labelColor}`}>
                    <LogTypeIcon category={log.category} className="w-4 h-4 shrink-0" />
                    <span>{log.logType}</span>
                  </span>
                  <time
                    dateTime={log.visitedDate}
                    className="font-mono text-[11px] text-[#6B7770] tabular-nums shrink-0"
                  >
                    {log.visitedDate}
                  </time>
                </div>

                {/* Row 2: Username + User Find Count */}
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#141A17] truncate">
                    {log.userName}
                  </span>
                  <span className="font-mono text-xs text-[#46524C] tabular-nums whitespace-nowrap shrink-0">
                    {log.userFindCount !== null
                      ? `${log.userFindCount.toLocaleString()} finds`
                      : 'Finds n/a'}
                  </span>
                </div>

                {/* Row 3: Log text (safe plain text, expandable) */}
                {log.text && (
                  <div className="mt-1.5">
                    <p
                      className={`text-xs leading-relaxed text-[#525E58] whitespace-pre-line break-words ${
                        !isExpanded && hasLongText ? 'line-clamp-2' : ''
                      }`}
                    >
                      {log.text}
                    </p>
                    {hasLongText && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(log.id)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#166534] hover:underline cursor-pointer"
                      >
                        {isExpanded ? (
                          <>
                            Show less <ChevronUp className="w-3 h-3" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            Read full log <ChevronDown className="w-3 h-3" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Footer note when Geocaching.com caps unauthenticated live scrape */}
      {cache?.isTruncatedByPublicLimit && (
        <div className="px-5 py-3.5 border-t border-[#E1E4DF] bg-[#FAFAF8] shrink-0 space-y-2">
          <p className="text-[11px] leading-relaxed text-[#525E58]">
            Geocaching.com limits public unauthenticated logbook requests to the{' '}
            <span className="font-mono font-medium text-[#141A17] tabular-nums">
              {cache.fetchedLogsCount}
            </span>{' '}
            most recent logs (of{' '}
            <span className="font-mono font-medium text-[#141A17] tabular-nums">
              {cache.totalLogsOnSite.toLocaleString()}
            </span>{' '}
            total). Load a GPX export to analyze all historical logs.
          </p>
          <button
            type="button"
            onClick={onTriggerGpxUpload}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] hover:text-[#14532D] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import GPX for full log history
          </button>
        </div>
      )}
    </aside>
  );
}
