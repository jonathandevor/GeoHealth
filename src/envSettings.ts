/**
 * Centralized environment and configuration settings for GeoHealthScore.
 * All tunable limits, thresholds, weights, and UI constants live here so
 * behavior can be adjusted from a single file.
 */
export const envSettings = {
  // Application version string displayed in the page footer.
  version: '0.1',

  /** Geocache lookup defaults and input validation rules. */
  lookup: {
    // Optional default GC code loaded automatically on startup (leave empty '' to start with a blank input).
    defaultGcCode: '',
    // Example GC code displayed in placeholder hints and validation error messages.
    exampleGcCode: 'GC12345',
    // Regular expression used to validate official Geocaching.com GC codes.
    gcCodePattern: /^GC[A-Z0-9]{1,7}$/,
  },

  /** Recently checked GC code history persistence settings. */
  history: {
    // Maximum number (N) of recently checked GC codes saved and displayed in the lookup bar.
    maxRecentGcCodes: 6,
    // Browser localStorage key used to persist recently checked GC codes across page reloads.
    storageKey: 'geohealthscore_recent_gc_codes',
  },

  /** Express server and anonymous Geocaching.com scraping settings. */
  scraper: {
    // Fallback HTTP port when process.env.PORT is not set.
    defaultPort: 3000,
    // Base Geocaching.com origin used to build canonical cache and logbook URLs.
    baseUrl: 'https://www.geocaching.com',
    // Safety cap on the maximum number of logbook pages requested for a single lookup.
    maxLogbookPages: 50,
    // Number of logs requested per logbook page from Geocaching.com.
    logsPerPage: 100,
    // Number of most recent logs Geocaching.com returns to anonymous (cookie-free) requests.
    publicLogLimit: 5,
    // Number of logbook pages fetched in parallel per batch when multiple pages are returned.
    logbookBatchSize: 4,
    // Number of owner hides requested per page from Geocaching.com search v2 API for Test 4.
    ownerHidesPerPage: 500,
    // Maximum number of search pages fetched when scanning an owner's other hides for Test 4.
    maxOwnerHidePages: 4,
    // Maximum time in milliseconds to wait for each upstream request to Geocaching.com.
    requestTimeoutMs: 12000,
    // Maximum allowed JSON request payload size for the Express server.
    jsonBodyLimit: '1mb',
    // HTTP User-Agent string sent with anonymous requests to Geocaching.com.
    browserUserAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },

  /** Composite Health Score status thresholds and listing-state caps. */
  healthScore: {
    // Composite health score (%) override when the cache listing is archived (drops score to 0%).
    archivedScoreCap: 0,
    // Composite health score (%) override when the cache listing is temporarily disabled (drops score to 0%).
    disabledScoreCap: 0,
    // Minimum composite score (%) required for a "Healthy" status.
    healthyThreshold: 80,
    // Minimum composite score (%) required for a "Watch" status (below healthyThreshold).
    watchThreshold: 60,
    // Minimum composite score (%) required for an "At Risk" status (below this is "Critical").
    atRiskThreshold: 35,
  },

  /** Per-test scoring weights, curves, and thresholds. */
  stats: {
    /** Test 0: Prerequisite gate checking whether the cache listing is currently archived or disabled. */
    listingStatus: {
      // Weight in the weighted average (0 because Test 0 acts as a pass/fail gate that drops the composite score to 0% if failed).
      weight: 0,
      // Test 0 score (%) when the geocache listing is active.
      activeScore: 100,
      // Test 0 score (%) when the geocache listing is archived or temporarily disabled.
      inactiveScore: 0,
    },

    /** Test 1: DNFs logged since the most recent Find log. */
    dnfsSinceLastFind: {
      // Relative weight of Test 1 in the composite Health Score (0.0 to 1.0).
      weight: 0.3,
      // Lookup table mapping consecutive DNF count (index 0, 1, 2, 3, 4, 5+) to base test score (%).
      baseScoresByDnfCount: [100, 76, 48, 25, 10, 0] as readonly number[],
      // Minimum lifetime find count for a cacher to be counted as an "experienced finder".
      experiencedFinderMinFinds: 1000,
      // Extra score penalty (%) subtracted per DNF logged by an experienced finder.
      experiencedDnfPenaltyPerLog: 4,
      // Upper cap (%) on the total extra penalty from experienced-finder DNFs.
      experiencedDnfMaxPenalty: 10,
      // Score recovery bonus (%) added if an Owner Maintenance log occurred after the DNFs.
      postDnfMaintenanceBonus: 25,
      // Maximum score (%) allowed after applying the post-DNF owner maintenance bonus.
      postDnfMaintenanceCap: 92,
      // Test 1 score (%) below which severity changes from "Nominal" to "Watch".
      cautionScoreThreshold: 80,
      // Test 1 score (%) below which severity changes from "Watch" to "Elevated Risk".
      riskScoreThreshold: 45,
    },

    /** Test 2: DNFs logged since the last Owner Maintenance log (or Publication). */
    dnfsSinceMaintenance: {
      // Relative weight of Test 2 in the composite Health Score (0.0 to 1.0).
      weight: 0.2,
      // Maximum DNF ratio (dnfs / attempts) considered low when exactly 1 DNF has occurred.
      singleDnfLowRateThreshold: 0.15,
      // Score (%) awarded for 1 DNF when the DNF ratio is below singleDnfLowRateThreshold.
      singleDnfLowRateScore: 88,
      // Score (%) awarded for 1 DNF when the DNF ratio is at or above singleDnfLowRateThreshold.
      singleDnfHighRateScore: 76,
      // Maximum DNF ratio considered low when exactly 2 DNFs have occurred.
      doubleDnfLowRateThreshold: 0.12,
      // Score (%) awarded for 2 DNFs when the DNF ratio is below doubleDnfLowRateThreshold.
      doubleDnfLowRateScore: 74,
      // Score (%) awarded for 2 DNFs when the DNF ratio is at or above doubleDnfLowRateThreshold.
      doubleDnfHighRateScore: 56,
      // Upper DNF count for the "moderate" scoring tier (3 through moderateDnfMaxCount).
      moderateDnfMaxCount: 4,
      // Maximum DNF ratio considered low within the moderate DNF count tier.
      moderateDnfLowRateThreshold: 0.1,
      // Score (%) awarded in the moderate DNF tier when DNF ratio is below moderateDnfLowRateThreshold.
      moderateDnfLowRateScore: 62,
      // Starting score (%) before penalties in the moderate DNF tier when DNF ratio is elevated.
      moderateDnfBaseScore: 64,
      // Score penalty (%) subtracted per DNF in the moderate DNF tier.
      moderateDnfCountPenalty: 9,
      // Multiplier applied to the DNF ratio (0..1) as an additional penalty in the moderate tier.
      moderateDnfRatePenalty: 35,
      // Minimum possible score (%) floor in the moderate DNF tier.
      moderateDnfFloorScore: 25,
      // Starting score (%) before penalties when DNF count exceeds moderateDnfMaxCount.
      highDnfBaseScore: 58,
      // Score penalty (%) subtracted per DNF in the high DNF tier.
      highDnfCountPenalty: 6,
      // Multiplier applied to the DNF ratio (0..1) as an additional penalty in the high DNF tier.
      highDnfRatePenalty: 60,
      // Test 2 score (%) below which severity changes from "Nominal" to "Watch".
      cautionScoreThreshold: 80,
      // Test 2 score (%) below which severity changes from "Watch" to "Elevated Risk".
      riskScoreThreshold: 45,
    },

    /** Test 3: Cache Age measuring days elapsed since publication. */
    cacheAge: {
      // Relative weight of Test 3 in the composite Health Score (0.0 to 1.0).
      weight: 0.1,
      // Baseline score (%) floor for a newly published cache (0 days old) before saturating toward 100%.
      baseScore: 50,
      // Characteristic cache age in days (1 year) controlling how quickly the age score saturates toward 100%.
      scaleDays: 365,
      // Test 3 score (%) at or above which severity is "Nominal".
      healthyScoreThreshold: 75,
      // Test 3 score (%) at or above which severity is "Watch" (below this is "Elevated Risk").
      cautionScoreThreshold: 55,
    },

    /** Test 4: Homogeneous Poisson process fit on DNF-free inter-find intervals. */
    findIntervalAnomaly: {
      // Relative weight of Test 4 in the composite Health Score (0.0 to 1.0).
      weight: 0.25,
      // Number of milliseconds in one calendar day used to convert timestamps into day intervals.
      msPerDay: 86_400_000,
      // Minimum number of clean (DNF-free) find-to-find intervals required to fit the Poisson rate λ.
      minIntervalsForFit: 2,
      // Minimum number of clean intervals before the low-sample-size advisory warning is hidden.
      minIntervalsForHighConfidence: 5,
      // Lower bound (in days) on mean interval to prevent division by zero when all finds occur on the same day.
      minMeanDaysFloor: 0.05,
      // Calibration exponent α in score = 100 * P(T >= t_now)^α (use 1.0 for direct 100 * P, or 0.5 for sqrt calibration).
      scoreExponent: 0.5,
      // Test 4 score (%) at or above which severity is "Nominal".
      healthyScoreThreshold: 70,
      // Test 4 score (%) at or above which severity is "Watch" (below this is "Elevated Risk").
      cautionScoreThreshold: 40,
    },

    /** Test 5: User hide history evaluating the owner's other hides and median longevity. */
    userHideHistory: {
      // Relative weight of Test 5 in the composite Health Score (0.0 to 1.0).
      weight: 0.15,
      // Score (%) assigned when the cache owner has zero other hides listed on Geocaching.com.
      zeroOtherHidesScore: 45,
      // Baseline score (%) floor for the hide-count sub-score before saturating toward 100%.
      countBaseScore: 35,
      // Characteristic number of other hides (scale constant) for the saturating hide-count sub-score.
      countScaleHides: 10,
      // Baseline score (%) floor for the median-longevity sub-score before saturating toward 100%.
      longevityBaseScore: 30,
      // Characteristic median longevity in days (~1.5 years) for the saturating longevity sub-score.
      longevityScaleDays: 548,
      // Relative weight of the hide-count sub-score inside Test 5 (countWeight + longevityWeight = 1.0).
      countWeight: 0.45,
      // Relative weight of the median-longevity sub-score inside Test 5 (countWeight + longevityWeight = 1.0).
      longevityWeight: 0.55,
      // Test 5 score (%) at or above which severity is "Nominal".
      healthyScoreThreshold: 75,
      // Test 5 score (%) at or above which severity is "Watch" (below this is "Elevated Risk").
      cautionScoreThreshold: 50,
    },
  },

  /** Interface display limits and Find Interval histogram SVG chart geometry. */
  ui: {
    // Character threshold above which logbook entries are truncated with a "Read full log" toggle.
    logPreviewCharLimit: 140,
    // Number of animated skeleton placeholder rows displayed in the Logbook while loading.
    loadingSkeletonRows: 6,
    /** Coordinate geometry, histogram binning, and fitted curve sampling for Test 3's chart. */
    chart: {
      // Internal SVG viewBox width in pixels.
      svgWidth: 760,
      // Internal SVG viewBox height in pixels.
      svgHeight: 300,
      // Left plot margin in SVG units (reserves space for Y-axis interval count labels).
      padLeft: 52,
      // Right plot margin in SVG units.
      padRight: 28,
      // Top plot margin in SVG units (reserves space for the time-since-last-find arrow and label).
      padTop: 38,
      // Bottom plot margin in SVG units (reserves space for X-axis day ticks and caption).
      padBottom: 46,
      // Multiplier applied to the tallest bar or fitted curve peak for Y-axis headroom.
      yHeadroomMultiplier: 1.18,
      // Fallback Y-axis maximum when no interval values exist.
      defaultEmptyYMax: 10,
      // Floating-point multiplicative factor applied to the square-root rule (HISTOGRAM_BINS_FACTOR * sqrt(n)) to set histogram bin count.
      HISTOGRAM_BINS_FACTOR: 2.0,
      // Minimum number of histogram bins generated across the observed interval range.
      minHistogramBins: 6,
      // Base maximum number of histogram bins before scaling by HISTOGRAM_BINS_FACTOR.
      maxHistogramBins: 20,
      // Number of evaluation points used to draw the smooth fitted exponential density curve.
      curveSamplePoints: 120,
      // Maximum ratio of time-since-last-find to max observed interval before clamping the arrow to the right edge.
      maxNowAxisMultiplier: 1.35,
      // Maximum number of tick labels shown along the X-axis.
      maxXAxisLabels: 7,
    },
  },
} as const;
