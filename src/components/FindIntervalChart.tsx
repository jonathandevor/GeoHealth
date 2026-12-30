import { useState } from 'react';
import { envSettings } from '../envSettings';
import type { FindIntervalStatsDetails, StatSeverity } from '../stats/types';

interface FindIntervalChartProps {
  details: FindIntervalStatsDetails;
  severity: StatSeverity;
  embedded?: boolean;
}

interface HoveredBinInfo {
  rangeLabel: string;
  observedCount: number;
  expectedCount: number;
}

function getSeverityColor(severity: StatSeverity): string {
  switch (severity) {
    case 'healthy':
      return '#15803D';
    case 'caution':
      return '#B45309';
    case 'risk':
      return '#B91C1C';
    default:
      return '#475569';
  }
}

export function FindIntervalChart({
  details,
  severity,
  embedded = false,
}: FindIntervalChartProps) {
  const [hoveredBin, setHoveredBin] = useState<HoveredBinInfo | null>(null);

  const {
    cleanIntervalCount,
    lambdaPerDay,
    meanDays,
    daysSinceLastFind,
    histogram,
    binWidthDays,
    sampleSizeWarning,
  } = details;

  const chartCfg = envSettings.ui.chart;
  const svgWidth = chartCfg.svgWidth;
  const svgHeight = chartCfg.svgHeight;
  const padLeft = chartCfg.padLeft;
  const padRight = chartCfg.padRight;
  const padTop = chartCfg.padTop;
  const padBottom = chartCfg.padBottom;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const hasFit =
    histogram.length > 0 &&
    lambdaPerDay !== null &&
    binWidthDays !== null &&
    cleanIntervalCount > 0;

  const histMaxX = histogram.length > 0 ? histogram[histogram.length - 1].endDays : 10;
  const nowVal = daysSinceLastFind ?? 0;
  const isNowOffScale =
    daysSinceLastFind !== null && daysSinceLastFind > histMaxX * chartCfg.maxNowAxisMultiplier;
  const xMax =
    daysSinceLastFind !== null && !isNowOffScale
      ? Math.max(histMaxX, daysSinceLastFind * 1.05)
      : histMaxX;

  // Compute Y maximum across observed bar heights and the fitted exponential curve peak at t = 0
  const maxBarCount = histogram.reduce((m, bin) => Math.max(m, bin.count), 0);
  const modelPeakAtZero =
    hasFit && lambdaPerDay !== null && binWidthDays !== null
      ? cleanIntervalCount * binWidthDays * lambdaPerDay
      : 0;
  const rawYMax = Math.max(maxBarCount, modelPeakAtZero, 1);
  const yMax = hasFit ? Math.ceil(rawYMax * chartCfg.yHeadroomMultiplier) : chartCfg.defaultEmptyYMax;

  const xToPx = (days: number) => padLeft + (Math.min(xMax, Math.max(0, days)) / xMax) * plotW;
  const yToPx = (count: number) => padTop + plotH - (Math.min(yMax, Math.max(0, count)) / yMax) * plotH;

  // Build 5 clean Y ticks
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => Math.round(yMax * frac));

  // Build X ticks
  const xTickCount = chartCfg.maxXAxisLabels;
  const xTicks = Array.from({ length: xTickCount }, (_, idx) =>
    Math.round((xMax * idx) / (xTickCount - 1)),
  );

  // Build smooth fitted Exponential density curve scaled to histogram counts:
  // y(t) = n * Δt * λ * exp(-λ * t)
  let fittedCurvePath = '';
  let tailAreaPath = '';

  if (hasFit && lambdaPerDay !== null && binWidthDays !== null) {
    const steps = chartCfg.curveSamplePoints;
    const curvePoints: Array<{ t: number; x: number; y: number }> = [];

    for (let i = 0; i <= steps; i += 1) {
      const t = (xMax * i) / steps;
      const expectedDensityCount =
        cleanIntervalCount * binWidthDays * lambdaPerDay * Math.exp(-lambdaPerDay * t);
      curvePoints.push({
        t,
        x: xToPx(t),
        y: yToPx(expectedDensityCount),
      });
    }

    fittedCurvePath = curvePoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    // Shade the survival tail P(T >= t_now) under the fitted curve when t_now is on-scale
    if (daysSinceLastFind !== null && !isNowOffScale) {
      const startT = Math.min(xMax, Math.max(0, daysSinceLastFind));
      const startY = yToPx(
        cleanIntervalCount * binWidthDays * lambdaPerDay * Math.exp(-lambdaPerDay * startT),
      );
      const tailPoints = curvePoints.filter((pt) => pt.t > startT);
      const baselineY = yToPx(0);
      const startX = xToPx(startT);
      const endX = xToPx(xMax);

      const segments = [
        `M ${startX.toFixed(1)} ${baselineY.toFixed(1)}`,
        `L ${startX.toFixed(1)} ${startY.toFixed(1)}`,
        ...tailPoints.map((pt) => `L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`),
        `L ${endX.toFixed(1)} ${baselineY.toFixed(1)}`,
        'Z',
      ];
      tailAreaPath = segments.join(' ');
    }
  }

  const accentColor = getSeverityColor(severity);
  const arrowX =
    daysSinceLastFind !== null
      ? isNowOffScale
        ? padLeft + plotW - 4
        : xToPx(nowVal)
      : null;

  // Keep the arrow label inside SVG horizontal bounds
  const getArrowLabelAnchor = (x: number): { textAnchor: 'start' | 'middle' | 'end'; dx: number } => {
    if (x < padLeft + 95) return { textAnchor: 'start', dx: 0 };
    if (x > padLeft + plotW - 95) return { textAnchor: 'end', dx: 0 };
    return { textAnchor: 'middle', dx: 0 };
  };

  return (
    <div
      id="interval-plot"
      className={
        embedded
          ? 'mt-5 border-t border-[#E1E4DF] -mx-6 -mb-6'
          : 'bg-white border border-[#E1E4DF] rounded-lg overflow-hidden'
      }
    >
      <div className="p-6">
        {!hasFit ? (
          <div className="py-10 text-center text-sm text-[#5C6962]">
            Not enough DNF-free consecutive find intervals to fit and plot the Poisson distribution.
          </div>
        ) : (
          <>
            {/* Interactive hover readout + legend */}
            <div className="mb-3 min-h-[22px] flex flex-wrap items-center justify-between gap-2 text-xs">
              {hoveredBin ? (
                <div className="flex flex-wrap items-center gap-x-2 text-[#141A17] font-mono tabular-nums">
                  <span className="font-semibold">{hoveredBin.rangeLabel}</span>
                  <span className="text-[#9CA5A0]">·</span>
                  <span>Observed: {hoveredBin.observedCount}</span>
                  <span className="text-[#9CA5A0]">·</span>
                  <span className="text-[#1D4ED8]">
                    Poisson model: {hoveredBin.expectedCount.toFixed(1)}
                  </span>
                </div>
              ) : (
                <span className="text-[#6B7770]">
                  Histogram of DNF-free find intervals overlaid with fitted Exponential PDF (λ·exp(−λt))
                </span>
              )}

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#5C6962]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#365344]/35 border border-[#365344]" />
                  Observed histogram
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-0.5 bg-[#1D4ED8]" />
                  Fitted Poisson model
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-[2px]"
                    style={{ backgroundColor: accentColor }}
                  />
                  Time since last find
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-auto min-w-[520px] select-none"
                role="img"
                aria-label="Histogram of inter-find intervals overlaid with the fitted homogeneous Poisson exponential model and an arrow marking time since the last find"
              >
                {/* Horizontal gridlines and Y axis labels */}
                {yTicks.map((tickVal, i) => {
                  const y = yToPx(tickVal);
                  return (
                    <g key={`ytick-${i}`}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={padLeft + plotW}
                        y2={y}
                        stroke="#E6E9E4"
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#6B7770] text-[10px] font-mono"
                      >
                        {tickVal}
                      </text>
                    </g>
                  );
                })}

                {/* Y-axis label */}
                <text
                  x={14}
                  y={padTop + plotH / 2}
                  textAnchor="middle"
                  transform={`rotate(-90 14 ${padTop + plotH / 2})`}
                  className="fill-[#76827B] text-[10px]"
                >
                  Intervals
                </text>

                {/* Shaded upper tail P(T >= t_now) under fitted exponential curve */}
                {tailAreaPath && (
                  <path
                    d={tailAreaPath}
                    fill={accentColor}
                    fillOpacity={0.14}
                  />
                )}

                {/* Observed Histogram Bars */}
                {histogram.map((bin, idx) => {
                  const x1 = xToPx(bin.startDays);
                  const x2 = xToPx(bin.endDays);
                  const gap = Math.min(2, (x2 - x1) * 0.12);
                  const barX = x1 + gap / 2;
                  const barW = Math.max(2, x2 - x1 - gap);
                  const barY = yToPx(bin.count);
                  const barH = Math.max(0, yToPx(0) - barY);

                  return (
                    <rect
                      key={`bin-${idx}`}
                      x={barX}
                      y={barY}
                      width={barW}
                      height={barH}
                      rx={1.5}
                      fill="#365344"
                      fillOpacity={0.28}
                      stroke="#365344"
                      strokeOpacity={0.65}
                      strokeWidth={1}
                      className="hover:fill-[#166534] hover:fill-opacity-45 transition-colors cursor-pointer"
                      onMouseEnter={() =>
                        setHoveredBin({
                          rangeLabel: `[${bin.startDays}, ${bin.endDays}) days`,
                          observedCount: bin.count,
                          expectedCount: bin.expectedCount,
                        })
                      }
                      onMouseLeave={() => setHoveredBin(null)}
                    />
                  );
                })}

                {/* Fitted Exponential Model Curve */}
                {fittedCurvePath && (
                  <path
                    d={fittedCurvePath}
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Mean interval (1/λ) subtle vertical guide */}
                {meanDays !== null && meanDays <= xMax && (
                  <g>
                    <line
                      x1={xToPx(meanDays)}
                      y1={padTop + 6}
                      x2={xToPx(meanDays)}
                      y2={padTop + plotH}
                      stroke="#1D4ED8"
                      strokeOpacity={0.35}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  </g>
                )}

                {/* Arrow at Time Since Last Find */}
                {arrowX !== null && daysSinceLastFind !== null && (
                  <g>
                    {/* Vertical marker line */}
                    <line
                      x1={arrowX}
                      y1={padTop - 2}
                      x2={arrowX}
                      y2={padTop + plotH}
                      stroke={accentColor}
                      strokeWidth={1.75}
                      strokeDasharray="4 3"
                    />
                    {/* Prominent downward arrow shaft + head pointing at the time since last find */}
                    {isNowOffScale ? (
                      <>
                        {/* Right-pointing off-scale arrow */}
                        <line
                          x1={arrowX - 18}
                          y1={padTop + 14}
                          x2={arrowX - 4}
                          y2={padTop + 14}
                          stroke={accentColor}
                          strokeWidth={2.25}
                        />
                        <polygon
                          points={`${arrowX},${padTop + 14} ${arrowX - 9},${padTop + 9} ${arrowX - 9},${padTop + 19}`}
                          fill={accentColor}
                        />
                      </>
                    ) : (
                      <>
                        {/* Downward-pointing arrow right onto the baseline / curve */}
                        <line
                          x1={arrowX}
                          y1={padTop - 10}
                          x2={arrowX}
                          y2={padTop + 4}
                          stroke={accentColor}
                          strokeWidth={2.25}
                        />
                        <polygon
                          points={`${arrowX},${padTop + 10} ${arrowX - 5.5},${padTop + 1} ${arrowX + 5.5},${padTop + 1}`}
                          fill={accentColor}
                        />
                      </>
                    )}
                    {/* Label above arrow */}
                    {(() => {
                      const anchor = getArrowLabelAnchor(arrowX);
                      const labelText = isNowOffScale
                        ? `Since last find: ${daysSinceLastFind.toFixed(1)}d →`
                        : `Since last find: ${daysSinceLastFind.toFixed(1)}d`;
                      return (
                        <text
                          x={arrowX + anchor.dx}
                          y={padTop - 16}
                          textAnchor={anchor.textAnchor}
                          fill={accentColor}
                          className="text-[11px] font-mono font-semibold"
                        >
                          {labelText}
                        </text>
                      );
                    })()}
                  </g>
                )}

                {/* X-axis baseline & ticks */}
                <line
                  x1={padLeft}
                  y1={padTop + plotH}
                  x2={padLeft + plotW}
                  y2={padTop + plotH}
                  stroke="#C5CAC4"
                  strokeWidth={1}
                />
                {xTicks.map((tickDays, idx) => {
                  const x = xToPx(tickDays);
                  return (
                    <g key={`xtick-${idx}`}>
                      <line
                        x1={x}
                        y1={padTop + plotH}
                        x2={x}
                        y2={padTop + plotH + 4}
                        stroke="#C5CAC4"
                        strokeWidth={1}
                      />
                      <text
                        x={x}
                        y={padTop + plotH + 17}
                        textAnchor="middle"
                        className="fill-[#6B7770] text-[10px] font-mono"
                      >
                        {tickDays}d
                      </text>
                    </g>
                  );
                })}

                {/* X-axis caption */}
                <text
                  x={padLeft + plotW / 2}
                  y={svgHeight - 6}
                  textAnchor="middle"
                  className="fill-[#76827B] text-[10px]"
                >
                  Time Interval Between Consecutive DNF-Free Finds (days)
                </text>
              </svg>
            </div>
          </>
        )}

        {sampleSizeWarning && (
          <p className="mt-3 text-xs text-[#5C6962]">
            {sampleSizeWarning}
          </p>
        )}
      </div>
    </div>
  );
}
