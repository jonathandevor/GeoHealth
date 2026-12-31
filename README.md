# GeoHealthScore

**GeoHealthScore** is a geocache health score analyzer that scrapes logs anonymously from `geocaching.com/geocache/<GC_CODE>`, displays the logbook with log-type icons, finder usernames, and finder find counts in a scrollable right-hand panel, and computes an extensible composite health score (`%`) from compartmentalized diagnostic tests.

## Features

- **Geocaching.com Lookup (Anonymous or Authenticated)**: Enter any valid GC code (for example `GC932C9`) to fetch cache metadata and logs. When a valid `GEOCACHING_COOKIE` secret (`gspkauth=...` or raw value) is configured on the server, the app verifies the session on load, displays **Status: Logged in** in green, and downloads all logbook pages; without a cookie (or if the cookie is invalid/expired), it falls back to anonymous access (5 most recent logs) and reports any cookie error.
- **GPX Import for Full History**: Because Geocaching.com limits anonymous (cookie-free) logbook requests to the 5 most recent logs, you can upload a Geocaching GPX export via **Import GPX** to analyze a cache's complete historical logbook locally.
- **Recently Checked History**: Remembers the past `N` checked GC codes locally for one-click re-analysis.
- **Scrollable Logbook**: Displays every log with its icon (Found, DNF, Maintenance, Attention, Note, Publish, Disabled), log type, date, username, finder find count, live filters, and expandable log text.
- **Modular Health Tests** (`src/stats/`):
  - **Test 0 — Listing Status** (`src/stats/stat0ListingStatus.ts`): Prerequisite gate check that verifies whether the geocache is currently archived or temporarily disabled; if so, the Composite Health Score immediately drops to `0 %`.
  - **Test 1 — DNFs Since Last Find** (`src/stats/stat1DnfsSinceLastFind.ts`): Counts consecutive DNFs since the most recent find and weighs experienced-finder DNFs and post-DNF owner maintenance.
  - **Test 2 — DNFs Since Last Maintenance** (`src/stats/stat2DnfsSinceMaintenance.ts`): Counts DNFs and DNF rate since the last Owner Maintenance log (or Publication).
  - **Test 3 — Cache Age** (`src/stats/statCacheAge.ts`): Measures the number of days since the cache was published (using the Publish Listing log when available, falling back to the Placed/Hidden date).
  - **Test 4 — Probability of Duration Since Last Find** (`src/stats/stat3FindIntervalAnomaly.ts`): Fits a homogeneous Poisson waiting-time distribution ($f(t) = \lambda e^{-\lambda t}$) to DNF-free consecutive find intervals, plots the interval histogram overlaid with the fitted curve and an arrow at the time since last find, and scores the cache from the survival probability $P(T \ge t) = e^{-\lambda t}$.
  - **Test 5 — User Hide History** (`src/stats/stat4UserHideHistory.ts`): Resolves the cache owner's true Geocaching.com username by following the **"A cache by"** profile link (rather than relying on the customizable display string), scans their other hides (`/play/results?hb=<owner>`), and scores both the number of other hides and their median longevity (time since Placed).

### Adding a New Health Test

1. Create a new calculator function in `src/stats/` implementing `HealthStatCalculator` (from `src/stats/types.ts`).
2. Add its tunable constants to `src/envSettings.ts`.
3. Append the calculator to `HEALTH_STAT_CALCULATORS` in `src/stats/healthEngine.ts`.

---

## How to Get Your Geocaching.com Cookie (`GEOCACHING_COOKIE`)

When accessing Geocaching.com anonymously (without a cookie), the site only returns the **5 most recent logs**. Setting the `GEOCACHING_COOKIE` server secret allows GeoHealthScore to download the complete log history for any cache.

### Steps to Copy Your `gspkauth` Cookie

1. Sign in to [geocaching.com](https://www.geocaching.com) in your web browser.
2. Open your browser's **Developer Tools** (`F12`, or `Cmd + Option + I` on Mac / `Ctrl + Shift + I` on Windows/Linux):
   - **Chrome / Edge / Brave**: Open the **Application** tab → expand **Cookies** in the left sidebar → click **`https://www.geocaching.com`**.
   - **Firefox**: Open the **Storage** tab → expand **Cookies** → click **`https://www.geocaching.com`**.
   - **Safari**: Enable Developer menu (*Settings → Advanced → Show features for web developers*), open **Web Inspector** → **Storage** tab → **Cookies** → **`https://www.geocaching.com`**.
3. Find the cookie named **`gspkauth`** (it is a long string, typically over 100 characters).
4. Double-click its **Value** column and copy the entire string.

### Setting the Secret

1. Add a server-side secret / environment variable named **`GEOCACHING_COOKIE`**.
2. Paste either the raw copied value or `gspkauth=<your_value>` (the server accepts both formats and strips accidental quotes/newlines).
3. Reload the app—the Logbook header checks the cookie automatically and shows **`Status: Logged in`** in green when valid.

### Notes & Security

- **Treat `gspkauth` like a password**: Never commit it into source files or share it publicly; store it only in environment secrets.
- **Session expiration**: Signing out of Geocaching.com in your browser or letting the session expire invalidates the cookie. If the Logbook shows an invalid/expired cookie warning, sign back in to geocaching.com, copy a fresh `gspkauth` value, and update `GEOCACHING_COOKIE`.

---

## Configuration Reference (`src/envSettings.ts`)

All tunable limits, thresholds, weights, and UI constants are centralized in `src/envSettings.ts`.

### General

| Setting | Default | Description |
| --- | --- | --- |
| `version` | `'0.1'` | Application version string displayed in the page footer. |

### `lookup`

| Setting | Default | Description |
| --- | --- | --- |
| `lookup.defaultGcCode` | `''` | Optional GC code loaded automatically on startup (left blank `''` by default). |
| `lookup.exampleGcCode` | `'GC12345'` | Example GC code shown in placeholder hints and validation error messages. |
| `lookup.gcCodePattern` | `/^GC[A-Z0-9]{1,7}$/` | Regular expression used to validate official GC codes on both client and server. |

### `history`

| Setting | Default | Description |
| --- | --- | --- |
| `history.maxRecentGcCodes` | `6` | Maximum number (`N`) of previously checked GC codes saved and displayed in the **Recently checked** bar. |
| `history.storageKey` | `'geohealthscore_recent_gc_codes'` | Browser `localStorage` key used to persist recently checked GC codes. |

### `scraper`

| Setting | Default | Description |
| --- | --- | --- |
| `scraper.defaultPort` | `3000` | Fallback HTTP port used by Express when `process.env.PORT` is not set. |
| `scraper.baseUrl` | `'https://www.geocaching.com'` | Base Geocaching.com origin used to construct canonical listing and logbook URLs. |
| `scraper.maxLogbookPages` | `50` | Maximum number of logbook pages requested during a single lookup. |
| `scraper.logsPerPage` | `100` | Number of logs requested per logbook page. |
| `scraper.publicLogLimit` | `5` | Number of most recent logs Geocaching.com exposes to anonymous (cookie-free) requests. |
| `scraper.logbookBatchSize` | `4` | Number of logbook pages fetched in parallel per batch when multiple pages exist. |
| `scraper.ownerHidesPerPage` | `500` | Number of owner hides requested per page from Geocaching.com search v2 API for Test 5. |
| `scraper.maxOwnerHidePages` | `4` | Maximum number of search pages fetched when scanning an owner's other hides for Test 5. |
| `scraper.requestTimeoutMs` | `12000` | Timeout in milliseconds for each upstream fetch to Geocaching.com. |
| `scraper.jsonBodyLimit` | `'1mb'` | Maximum JSON body size accepted by the Express server. |
| `scraper.browserUserAgent` | Chrome desktop UA | HTTP `User-Agent` header sent on anonymous requests to Geocaching.com. |

### `healthScore`

| Setting | Default | Description |
| --- | --- | --- |
| `healthScore.archivedScoreCap` | `0` | Composite health score (`%`) override when a cache listing is archived. |
| `healthScore.disabledScoreCap` | `0` | Composite health score (`%`) override when a cache listing is temporarily disabled. |
| `healthScore.healthyThreshold` | `80` | Minimum composite score (`%`) required for a **Healthy** status. |
| `healthScore.watchThreshold` | `60` | Minimum composite score (`%`) required for a **Watch** status. |
| `healthScore.atRiskThreshold` | `35` | Minimum composite score (`%`) required for an **At Risk** status (below this is **Critical**). |

### `stats.listingStatus` (Test 0)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0` | Gate weight (`0` so active caches keep full 100% weight across Tests 1–5, while archived/disabled listings drop the composite score to `0 %`). |
| `activeScore` | `100` | Test 0 score (`%`) when the listing is active. |
| `inactiveScore` | `0` | Test 0 score (`%`) when the listing is archived or temporarily disabled. |

### `stats.dnfsSinceLastFind` (Test 1)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0.3` | Relative weight of Test 1 in the composite Health Score. |
| `baseScoresByDnfCount` | `[100, 76, 48, 25, 10, 0]` | Base score (`%`) indexed by consecutive DNF count (`0` through `5+`). |
| `experiencedFinderMinFinds` | `1000` | Minimum finder find count required to count as an experienced finder. |
| `experiencedDnfPenaltyPerLog` | `4` | Extra penalty (`%`) deducted per DNF logged by an experienced finder. |
| `experiencedDnfMaxPenalty` | `10` | Maximum cumulative extra penalty (`%`) from experienced-finder DNFs. |
| `postDnfMaintenanceBonus` | `25` | Score bonus (`%`) added when an Owner Maintenance log follows recent DNFs. |
| `postDnfMaintenanceCap` | `92` | Maximum score (`%`) allowed after applying the post-DNF maintenance bonus. |
| `cautionScoreThreshold` | `80` | Score (`%`) below which Test 1 severity transitions from **Nominal** to **Watch**. |
| `riskScoreThreshold` | `45` | Score (`%`) below which Test 1 severity transitions from **Watch** to **Elevated Risk**. |

### `stats.dnfsSinceMaintenance` (Test 2)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0.2` | Relative weight of Test 2 in the composite Health Score. |
| `singleDnfLowRateThreshold` | `0.15` | DNF ratio threshold below which 1 DNF is treated as low-rate. |
| `singleDnfLowRateScore` | `88` | Score (`%`) for 1 DNF when DNF ratio is below `singleDnfLowRateThreshold`. |
| `singleDnfHighRateScore` | `76` | Score (`%`) for 1 DNF when DNF ratio is at or above `singleDnfLowRateThreshold`. |
| `doubleDnfLowRateThreshold` | `0.12` | DNF ratio threshold below which 2 DNFs are treated as low-rate. |
| `doubleDnfLowRateScore` | `74` | Score (`%`) for 2 DNFs when DNF ratio is below `doubleDnfLowRateThreshold`. |
| `doubleDnfHighRateScore` | `56` | Score (`%`) for 2 DNFs when DNF ratio is at or above `doubleDnfLowRateThreshold`. |
| `moderateDnfMaxCount` | `4` | Maximum DNF count for the moderate tier (`3` through `moderateDnfMaxCount`). |
| `moderateDnfLowRateThreshold` | `0.1` | DNF ratio threshold below which moderate-tier DNFs receive `moderateDnfLowRateScore`. |
| `moderateDnfLowRateScore` | `62` | Score (`%`) in the moderate tier when DNF ratio is low. |
| `moderateDnfBaseScore` | `64` | Starting score (`%`) in the moderate tier before count and rate penalties. |
| `moderateDnfCountPenalty` | `9` | Penalty (`%`) subtracted per DNF in the moderate tier. |
| `moderateDnfRatePenalty` | `35` | Multiplier applied to DNF ratio (`0..1`) in the moderate tier. |
| `moderateDnfFloorScore` | `25` | Minimum score (`%`) floor in the moderate tier. |
| `highDnfBaseScore` | `58` | Starting score (`%`) when DNF count exceeds `moderateDnfMaxCount`. |
| `highDnfCountPenalty` | `6` | Penalty (`%`) subtracted per DNF in the high DNF tier. |
| `highDnfRatePenalty` | `60` | Multiplier applied to DNF ratio (`0..1`) in the high DNF tier. |
| `cautionScoreThreshold` | `80` | Score (`%`) below which Test 2 severity transitions from **Nominal** to **Watch**. |
| `riskScoreThreshold` | `45` | Score (`%`) below which Test 2 severity transitions from **Watch** to **Elevated Risk**. |

### `stats.cacheAge` (Test 3)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0.1` | Relative weight of Test 3 in the composite Health Score. |
| `baseScore` | `50` | Baseline score (`%`) floor for a newly published cache (`0` days old) before saturating toward `100 %`. |
| `scaleDays` | `365` | Characteristic cache age in days (1 year) controlling how quickly the age score saturates toward `100 %`. |
| `healthyScoreThreshold` | `75` | Score (`%`) at or above which Test 3 severity is **Nominal**. |
| `cautionScoreThreshold` | `55` | Score (`%`) at or above which Test 3 severity is **Watch** (below is **Elevated Risk**). |

### `stats.findIntervalAnomaly` (Test 4)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0.25` | Relative weight of Test 4 in the composite Health Score. |
| `msPerDay` | `86_400_000` | Milliseconds per calendar day used for interval day calculations. |
| `minIntervalsForFit` | `2` | Minimum clean (DNF-free) find-to-find intervals required to fit the Poisson rate ($\lambda$). |
| `minIntervalsForHighConfidence` | `5` | Minimum clean intervals required before hiding the small-sample advisory message. |
| `minMeanDaysFloor` | `0.05` | Lower bound (days) on mean interval to prevent division by zero when finds occur on the same day. |
| `scoreExponent` | `0.5` | Calibration exponent $\alpha$ in $\text{score} = 100 \cdot P(T \ge t)^{\alpha}$ (`1.0` for linear, `0.5` for square-root calibration). |
| `healthyScoreThreshold` | `70` | Score (`%`) at or above which Test 4 severity is **Nominal**. |
| `cautionScoreThreshold` | `40` | Score (`%`) at or above which Test 4 severity is **Watch** (below is **Elevated Risk**). |

### `stats.userHideHistory` (Test 5)

| Setting | Default | Description |
| --- | --- | --- |
| `weight` | `0.15` | Relative weight of Test 5 in the composite Health Score. |
| `zeroOtherHidesScore` | `45` | Score (`%`) assigned when the cache owner has zero other hides listed. |
| `countBaseScore` | `35` | Baseline floor (`%`) for the hide-count sub-score before saturating toward `100 %`. |
| `countScaleHides` | `10` | Characteristic number of other hides controlling the hide-count saturation curve. |
| `longevityBaseScore` | `30` | Baseline floor (`%`) for the median-longevity sub-score before saturating toward `100 %`. |
| `longevityScaleDays` | `548` | Characteristic median longevity in days (~1.5 years) controlling the longevity saturation curve. |
| `countWeight` | `0.45` | Relative weight of the hide-count sub-score inside Test 5. |
| `longevityWeight` | `0.55` | Relative weight of the median-longevity sub-score inside Test 5. |
| `healthyScoreThreshold` | `75` | Score (`%`) at or above which Test 5 severity is **Nominal**. |
| `cautionScoreThreshold` | `50` | Score (`%`) at or above which Test 5 severity is **Watch** (below is **Elevated Risk**). |

### `ui` & `ui.chart`

| Setting | Default | Description |
| --- | --- | --- |
| `ui.logPreviewCharLimit` | `140` | Maximum characters shown in a logbook entry before collapsing behind **Read full log**. |
| `ui.loadingSkeletonRows` | `6` | Number of placeholder skeleton rows shown in the Logbook while loading. |
| `ui.chart.svgWidth` | `760` | Internal SVG `viewBox` width for the Test 4 interval histogram chart. |
| `ui.chart.svgHeight` | `300` | Internal SVG `viewBox` height for the Test 4 interval histogram chart. |
| `ui.chart.padLeft` | `52` | Left margin inside the SVG plot (space for Y-axis interval count labels). |
| `ui.chart.padRight` | `28` | Right margin inside the SVG plot. |
| `ui.chart.padTop` | `38` | Top margin inside the SVG plot (space for the time-since-last-find arrow and label). |
| `ui.chart.padBottom` | `46` | Bottom margin inside the SVG plot (space for X-axis day ticks and caption). |
| `ui.chart.yHeadroomMultiplier` | `1.18` | Multiplier applied to the tallest bar or fitted curve peak for top Y-axis headroom. |
| `ui.chart.defaultEmptyYMax` | `10` | Fallback Y-axis max when no intervals exist. |
| `ui.chart.HISTOGRAM_BINS_FACTOR` | `2.0` | Floating-point multiplicative factor applied to the square-root rule ($\lceil \text{factor} \cdot \sqrt{n} \rceil$) to increase histogram bin granularity. |
| `ui.chart.minHistogramBins` | `6` | Minimum number of histogram bins generated across the observed interval range. |
| `ui.chart.maxHistogramBins` | `20` | Base maximum number of histogram bins before scaling by `HISTOGRAM_BINS_FACTOR`. |
| `ui.chart.curveSamplePoints` | `120` | Number of evaluation points used to draw the smooth fitted exponential density curve. |
| `ui.chart.maxNowAxisMultiplier` | `1.35` | Maximum ratio of time-since-last-find to max observed interval before clamping the arrow to the right edge. |
| `ui.chart.maxXAxisLabels` | `7` | Maximum number of day tick labels printed along the X-axis. |
