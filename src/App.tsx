import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, RefreshCw, Search, Upload } from 'lucide-react';
import { envSettings } from './envSettings';
import { HealthScorePanel } from './components/HealthScorePanel';
import { LogbookPanel } from './components/LogbookPanel';
import { StatBreakdownGrid } from './components/StatBreakdownGrid';
import { evaluateGeocacheHealth } from './stats/healthEngine';
import type { AuthStatusPayload, GeocachePayload } from './stats/types';
import { parseGeocachingGpx } from './utils/gpxParser';

function loadRecentGcCodes(): string[] {
  try {
    const raw = window.localStorage.getItem(envSettings.history.storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && envSettings.lookup.gcCodePattern.test(item))
      .slice(0, envSettings.history.maxRecentGcCodes);
  } catch {
    return [];
  }
}

function saveRecentGcCodes(codes: string[]): void {
  try {
    window.localStorage.setItem(envSettings.history.storageKey, JSON.stringify(codes));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export default function App() {
  const [gcInput, setGcInput] = useState<string>(envSettings.lookup.defaultGcCode);
  const [payload, setPayload] = useState<GeocachePayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [recentCodes, setRecentCodes] = useState<string[]>(() => loadRecentGcCodes());
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recordRecentCode = useCallback((code: string) => {
    setRecentCodes((prev) => {
      const next = [code, ...prev.filter((item) => item !== code)].slice(
        0,
        envSettings.history.maxRecentGcCodes,
      );
      saveRecentGcCodes(next);
      return next;
    });
  }, []);

  const lookupGeocache = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      setGcInput(normalized);

      if (!normalized) {
        setErrorMessage(
          `Please enter a GC code (for example, ${envSettings.lookup.exampleGcCode}) and try again.`,
        );
        return;
      }

      if (!envSettings.lookup.gcCodePattern.test(normalized)) {
        setErrorMessage(
          `"${normalized}" is not a valid GC code. GC codes start with "GC" followed by 1 to 7 letters or digits (for example, ${envSettings.lookup.exampleGcCode}). Please try again.`,
        );
        return;
      }

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await fetch(`/api/geocache/${encodeURIComponent(normalized)}`);
        const data = (await response.json()) as GeocachePayload & { error?: string };

        if (!response.ok) {
          setErrorMessage(
            data.error ||
              `Could not find geocache "${normalized}". Please check the GC code and try again.`,
          );
          return;
        }

        setPayload(data);
        setActiveCode(data.cache.gcCode);
        recordRecentCode(data.cache.gcCode);
      } catch {
        setErrorMessage(
          'Network error while fetching geocache logs. Please check your connection and try again.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [recordRecentCode],
  );

  useEffect(() => {
    let cancelled = false;
    setIsCheckingAuth(true);
    fetch('/api/auth-status')
      .then((res) => (res.ok ? (res.json() as Promise<AuthStatusPayload>) : null))
      .then((data) => {
        if (!cancelled && data) {
          setAuthStatus(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthStatus({
            hasCookie: false,
            loggedIn: false,
            status: 'error',
            username: null,
            error: 'Unable to check Geocaching.com login status right now.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingAuth(false);
        }
      });

    if (envSettings.lookup.defaultGcCode) {
      void lookupGeocache(envSettings.lookup.defaultGcCode);
    }
    return () => {
      cancelled = true;
    };
  }, [lookupGeocache]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void lookupGeocache(gcInput);
  };

  const handleTriggerGpxUpload = () => {
    fileInputRef.current?.click();
  };

  const handleGpxFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setIsLoading(true);
    try {
      const xmlText = await file.text();
      const parsed = parseGeocachingGpx(xmlText);
      setPayload(parsed);
      setGcInput(parsed.cache.gcCode);
      setActiveCode(parsed.cache.gcCode);
      recordRecentCode(parsed.cache.gcCode);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to parse the selected GPX file. Please try another file.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  const healthReport = useMemo(() => {
    if (!payload) return null;
    return evaluateGeocacheHealth(payload.logs, payload.cache, Date.now());
  }, [payload]);

  return (
    <div className="min-h-screen bg-[#F6F6F3] text-[#141A17] flex flex-col">
      {/* Hidden GPX file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".gpx,.xml"
        onChange={handleGpxFileChange}
        className="hidden"
        aria-label="Import Geocaching GPX file"
      />

      {/* Main Workspace */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-8 py-6 sm:py-8">
        {/* Lookup Toolbar */}
        <section
          aria-label="Geocache lookup"
          className="bg-white border border-[#E1E4DF] rounded-lg p-5 sm:p-6 mb-6"
        >
          <div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141A17] text-balance">
                Geocache Health Score
              </h1>
            </div>

            <form
              onSubmit={handleSubmit}
              className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
            >
              <div className="flex-1 max-w-md">
                <label
                  htmlFor="gc-code-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#166534] mb-1.5"
                >
                  Enter GC Code
                </label>
                <div className="relative">
                  <Search
                    className="w-5 h-5 text-[#166534] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="gc-code-input"
                    type="text"
                    value={gcInput}
                    onChange={(e) => setGcInput(e.target.value.toUpperCase())}
                    placeholder={`e.g. ${envSettings.lookup.exampleGcCode}`}
                    spellCheck={false}
                    autoCapitalize="characters"
                    className="w-full h-14 pl-12 pr-4 font-mono text-xl font-bold tracking-wider bg-white border-2 border-[#166534]/55 rounded-lg text-[#141A17] shadow-xs placeholder:text-[#86918B] placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:border-[#166534] focus:ring-4 focus:ring-[#166534]/15 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="h-14 px-7 inline-flex items-center justify-center gap-2 text-base font-semibold text-white bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Downloading...
                  </>
                ) : (
                  'Analyze Cache'
                )}
              </button>

              <button
                type="button"
                onClick={handleTriggerGpxUpload}
                className="h-14 px-4 sm:ml-auto inline-flex items-center justify-center gap-2 text-sm font-medium text-[#2E3833] bg-[#F2F3F0] hover:bg-[#E7EAE5] border border-[#D8DCD6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Import GPX
              </button>
            </form>
          </div>

          {/* Past N checked GC codes */}
          <div className="mt-4 pt-3.5 border-t border-[#ECEEE9] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5C6962]">
            <div className="flex flex-wrap items-center gap-2">
              <span>Recently checked:</span>
              {recentCodes.length > 0 ? (
                recentCodes.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => void lookupGeocache(code)}
                    className={`font-mono px-2.5 py-1 rounded transition-colors whitespace-nowrap cursor-pointer ${
                      activeCode === code
                        ? 'bg-[#166534]/10 text-[#166534] font-semibold'
                        : 'bg-[#F2F3F0] text-[#2E3833] hover:bg-[#E7EAE5]'
                    }`}
                  >
                    {code}
                  </button>
                ))
              ) : (
                <span className="text-[#76827B]">None yet</span>
              )}
            </div>
            <span className="font-mono text-[11px] text-[#76827B]">
              {gcInput.trim() || activeCode
                ? `Source: geocaching.com/geocache/${gcInput.trim() || activeCode}`
                : 'Source: geocaching.com'}
            </span>
          </div>

          {/* Error banner for invalid GC codes or lookup errors */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-4 p-4 rounded-md bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-3 text-sm text-[#991B1B]"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#B91C1C]" aria-hidden="true" />
              <div className="flex-1">
                <p className="font-medium text-[#7F1D1D]">Unable to analyze geocache</p>
                <p className="mt-0.5 text-xs text-[#991B1B] leading-relaxed">{errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-medium text-[#991B1B] hover:text-[#7F1D1D] underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>

        {/* Two-column workspace: Analytics Left | Scroll-Down Logbook Right */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_430px] gap-6 items-start">
          {/* Left Column: Cache Identity + Health Score + Modular Stats + Interval Chart */}
          <div className="space-y-6 min-w-0">
            {isLoading && !payload ? (
              <div className="space-y-6">
                <div className="bg-white border border-[#E1E4DF] rounded-lg p-8 animate-pulse space-y-4">
                  <div className="h-4 w-32 bg-[#ECEEE9] rounded" />
                  <div className="h-12 w-48 bg-[#ECEEE9] rounded" />
                  <div className="h-2.5 w-full bg-[#ECEEE9] rounded-full" />
                </div>
                <div className="bg-white border border-[#E1E4DF] rounded-lg p-8 animate-pulse h-64" />
              </div>
            ) : payload && healthReport ? (
              <>
                {/* Cache Identity Header (clean unboxed metadata with typographic separators) */}
                <div className="px-1 flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6962]">
                      <span className="font-mono font-semibold text-[#166534]">
                        {payload.cache.gcCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{payload.cache.cacheType}</span>
                      {payload.cache.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{payload.cache.location}</span>
                        </>
                      )}
                      {payload.cache.source === 'gpx' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#141A17]">GPX Import</span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold text-[#141A17] truncate">
                      {payload.cache.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C6962] tabular-nums">
                      <span>Owner: {payload.cache.owner}</span>
                      {payload.cache.hiddenDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Hidden {payload.cache.hiddenDate}</span>
                        </>
                      )}
                      {payload.cache.difficulty && payload.cache.terrain && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            D {payload.cache.difficulty} / T {payload.cache.terrain}
                          </span>
                        </>
                      )}
                      {payload.cache.size && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{payload.cache.size}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <a
                    href={payload.cache.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] hover:text-[#14532D] hover:underline whitespace-nowrap shrink-0"
                  >
                    Open listing
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>

                {/* Health Score Focal Panel */}
                <HealthScorePanel cache={payload.cache} report={healthReport} />

                {/* Sequential Health Tests (Test 1, Test 2, Test 3 + Interval Plot) */}
                <StatBreakdownGrid
                  stats={healthReport.stats}
                  intervalDetails={healthReport.intervalDetails}
                />

                {/* Extensible Scoring Methodology Section */}
                <section
                  id="methodology"
                  className="bg-white border border-[#E1E4DF] rounded-lg px-6 py-5"
                >
                  <h2 className="font-display text-base font-semibold text-[#141A17]">
                    How the Health Score is Calculated
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4B5751]">
                    Test 0 first checks whether the listing is currently archived or temporarily disabled—if so, the Composite Health Score immediately drops to 0%. For active caches, the composite score combines five independent diagnostic functions weighted by signal strength: recent DNF streak since the last find ({Math.round(envSettings.stats.dnfsSinceLastFind.weight * 100)}%), cumulative DNFs since the last owner maintenance or publication ({Math.round(envSettings.stats.dnfsSinceMaintenance.weight * 100)}%), cache age in days since publication ({Math.round(envSettings.stats.cacheAge.weight * 100)}%), a homogeneous Poisson waiting-time model fitted to DNF-free find intervals scoring the tail probability P(T ≥ t) ({Math.round(envSettings.stats.findIntervalAnomaly.weight * 100)}%), and the owner&apos;s hide history based on their other active hides and median longevity ({Math.round(envSettings.stats.userHideHistory.weight * 100)}%). If a statistic lacks enough samples or authentication to compute reliably, its weight is automatically redistributed across the remaining modules.
                  </p>
                </section>
              </>
            ) : (
              <div className="bg-white border border-[#E1E4DF] rounded-lg p-10 text-center">
                <p className="font-display text-lg font-semibold text-[#141A17]">
                  Ready to inspect a geocache
                </p>
                <p className="mt-1.5 text-sm text-[#5C6962]">
                  Enter any valid GC code above or import a Geocaching GPX file to compute its health score.
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Scroll-Down Logbook Window */}
          <LogbookPanel
            cache={payload?.cache ?? null}
            logs={payload?.logs ?? []}
            isLoading={isLoading}
            authStatus={authStatus}
            isCheckingAuth={isCheckingAuth}
            onTriggerGpxUpload={handleTriggerGpxUpload}
          />
        </div>
      </main>

      <footer className="mt-12 border-t border-[#E1E4DF] bg-white">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6B7770]">
          <span>GeoHealthScore · Geocache Health Score</span>
          <span>Live data fetched from geocaching.com</span>
        </div>
      </footer>
    </div>
  );
}
