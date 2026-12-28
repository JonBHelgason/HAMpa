import { useEffect, useId, useMemo, useState } from 'react';
import type {
  DiaryEntry,
  GarminDayRecord,
  HealthMilestone,
  WeightEntry,
} from '../../db/schema';
import {
  getMondayOfWeek,
  parseDateKey,
  shiftDateKey,
  toDateKey,
} from '../../domain/dates';

export type HealthTimeframe = '7d' | '30d' | '90d' | '1y' | '6y';
export type HealthKpiMetric = 'sleepHrs' | 'hrvMs' | 'steps' | 'weightKg';

export interface AggregatedPoint {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  sleepHrs: number | null;
  sleepScore: number | null;
  hrvMs: number | null;
  bbHigh: number | null;
  steps: number | null;
  weightKg: number | null;
  moodAvg: number | null;
  energyAvg: number | null;
  interestAvg: number | null;
}

function mean(vals: number[]): number | null {
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function getCutoffDateKey(timeframe: HealthTimeframe, todayKey: string): string {
  switch (timeframe) {
    case '7d':
      return shiftDateKey(todayKey, -6);
    case '30d':
      return shiftDateKey(todayKey, -29);
    case '90d':
      return shiftDateKey(todayKey, -89);
    case '1y':
      return shiftDateKey(todayKey, -364);
    case '6y':
      return shiftDateKey(todayKey, -365 * 6);
  }
}

export function buildHealthSeries(
  timeframe: HealthTimeframe,
  garmin: Record<string, GarminDayRecord>,
  weights: WeightEntry[],
  diaryEntries: DiaryEntry[],
  todayKey: string = toDateKey(),
): AggregatedPoint[] {
  const cutoff = getCutoffDateKey(timeframe, todayKey);

  const weightByDay = new Map<string, number>();
  for (const w of weights) {
    if (w.dateKey >= cutoff && w.dateKey <= todayKey) {
      weightByDay.set(w.dateKey, w.kg);
    }
  }
  const diaryByDay = new Map<string, DiaryEntry>();
  for (const d of diaryEntries) {
    if (d.dateKey >= cutoff && d.dateKey <= todayKey) {
      diaryByDay.set(d.dateKey, d);
    }
  }

  const allDatesSet = new Set<string>();
  for (const dk of Object.keys(garmin)) {
    if (dk >= cutoff && dk <= todayKey) allDatesSet.add(dk);
  }
  for (const dk of weightByDay.keys()) allDatesSet.add(dk);
  for (const dk of diaryByDay.keys()) allDatesSet.add(dk);

  if (timeframe === '7d' || timeframe === '30d') {
    let cur = cutoff;
    while (cur <= todayKey) {
      allDatesSet.add(cur);
      cur = shiftDateKey(cur, 1);
    }
  }

  const sortedDates = Array.from(allDatesSet).sort();
  if (sortedDates.length === 0) return [];

  const bucketFn = (
    dk: string,
  ): { key: string; label: string; startDate: string; endDate: string } => {
    if (timeframe === '1y') {
      const monday = toDateKey(getMondayOfWeek(parseDateKey(dk)));
      const sunday = shiftDateKey(monday, 6);
      const [, mm, dd] = monday.split('-');
      return {
        key: monday,
        label: `${Number(dd)}.${Number(mm)}.`,
        startDate: monday,
        endDate: sunday,
      };
    }
    if (timeframe === '6y') {
      const ym = dk.slice(0, 7);
      const [yy, mm] = ym.split('-');
      const monthEnd = toDateKey(new Date(Number(yy), Number(mm), 0, 12, 0, 0, 0));
      return {
        key: ym,
        label: `${Number(mm)}/${yy.slice(2)}`,
        startDate: `${ym}-01`,
        endDate: monthEnd,
      };
    }
    const [, mm, dd] = dk.split('-');
    return {
      key: dk,
      label: `${Number(dd)}.${Number(mm)}.`,
      startDate: dk,
      endDate: dk,
    };
  };

  const buckets = new Map<
    string,
    {
      label: string;
      startDate: string;
      endDate: string;
      sleepHrs: number[];
      sleepScore: number[];
      hrvMs: number[];
      bbHigh: number[];
      steps: number[];
      weightKg: number[];
      mood: number[];
      energy: number[];
      interest: number[];
    }
  >();

  for (const dk of sortedDates) {
    const { key, label, startDate, endDate } = bucketFn(dk);
    let b = buckets.get(key);
    if (!b) {
      b = {
        label,
        startDate,
        endDate,
        sleepHrs: [],
        sleepScore: [],
        hrvMs: [],
        bbHigh: [],
        steps: [],
        weightKg: [],
        mood: [],
        energy: [],
        interest: [],
      };
      buckets.set(key, b);
    }
    if (dk < b.startDate) b.startDate = dk;
    if (dk > b.endDate) b.endDate = dk;

    const g = garmin[dk];
    if (g) {
      if (typeof g.sleep_hrs === 'number') b.sleepHrs.push(g.sleep_hrs);
      if (typeof g.sleep_score === 'number') b.sleepScore.push(g.sleep_score);
      if (typeof g.hrv_ms === 'number') b.hrvMs.push(g.hrv_ms);
      if (typeof g.bb_high === 'number') b.bbHigh.push(g.bb_high);
      if (typeof g.steps === 'number') b.steps.push(g.steps);
      if (!weightByDay.has(dk) && typeof g.weight_kg === 'number') {
        b.weightKg.push(g.weight_kg);
      }
    }

    const wKg = weightByDay.get(dk);
    if (typeof wKg === 'number') {
      b.weightKg.push(wKg);
    }

    const d = diaryByDay.get(dk);
    if (d) {
      if (typeof d.morning?.mood === 'number') b.mood.push(d.morning.mood);
      if (typeof d.evening?.mood === 'number') b.mood.push(d.evening.mood);
      if (typeof d.morning?.energy === 'number') b.energy.push(d.morning.energy);
      if (typeof d.evening?.interest === 'number') b.interest.push(d.evening.interest);
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, b]) => ({
      key,
      label: b.label,
      startDate: b.startDate,
      endDate: b.endDate,
      sleepHrs: mean(b.sleepHrs),
      sleepScore: mean(b.sleepScore),
      hrvMs: mean(b.hrvMs),
      bbHigh: mean(b.bbHigh),
      steps: mean(b.steps),
      weightKg: mean(b.weightKg),
      moodAvg: mean(b.mood),
      energyAvg: mean(b.energy),
      interestAvg: mean(b.interest),
    }));
}

function buildLinePath(
  points: Array<{ x: number; y: number } | null>,
): string {
  let d = '';
  let penDown = false;
  for (const p of points) {
    if (!p) {
      penDown = false;
      continue;
    }
    d += `${penDown ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)} `;
    penDown = true;
  }
  return d.trim();
}

export function findMilestoneX(
  series: AggregatedPoint[],
  milestoneDate: string,
  xForIndex: (i: number) => number,
): number | null {
  if (series.length === 0) return null;
  const firstStart = series[0].startDate;
  const lastEnd = series[series.length - 1].endDate;
  if (milestoneDate < firstStart || milestoneDate > lastEnd) return null;

  const exactIdx = series.findIndex(
    (p) => p.startDate <= milestoneDate && p.endDate >= milestoneDate,
  );
  if (exactIdx >= 0) return xForIndex(exactIdx);

  // Sparse daily series (e.g. 90d): interpolate between surrounding buckets.
  for (let i = 0; i < series.length - 1; i++) {
    const prev = series[i];
    const next = series[i + 1];
    if (prev.endDate < milestoneDate && next.startDate > milestoneDate) {
      const prevMs = parseDateKey(prev.endDate).getTime();
      const nextMs = parseDateKey(next.startDate).getTime();
      const targetMs = parseDateKey(milestoneDate).getTime();
      const span = nextMs - prevMs;
      const ratio = span > 0 ? Math.max(0, Math.min(1, (targetMs - prevMs) / span)) : 0.5;
      return xForIndex(i) + (xForIndex(i + 1) - xForIndex(i)) * ratio;
    }
  }
  return null;
}

const KPI_META: Record<
  HealthKpiMetric,
  { title: string; unit: string; chartLabel: string; format: (v: number) => string; axisFormat: (v: number) => string }
> = {
  sleepHrs: {
    title: 'Svefn',
    unit: 'klst.',
    chartLabel: 'Svefn (klst.)',
    format: (v) => `${v.toFixed(1).replace('.', ',')} klst.`,
    axisFormat: (v) => v.toFixed(1).replace('.', ','),
  },
  hrvMs: {
    title: 'HRV',
    unit: 'ms',
    chartLabel: 'HRV (ms)',
    format: (v) => `${Math.round(v)} ms`,
    axisFormat: (v) => `${Math.round(v)}`,
  },
  steps: {
    title: 'Skref',
    unit: 'skr.',
    chartLabel: 'Skref',
    format: (v) => Math.round(v).toLocaleString('is-IS'),
    axisFormat: (v) => `${Math.round(v / 1000)}k`,
  },
  weightKg: {
    title: 'Þyngd',
    unit: 'kg',
    chartLabel: 'Þyngd (kg)',
    format: (v) => `${v.toFixed(1).replace('.', ',')} kg`,
    axisFormat: (v) => `${Math.round(v)}`,
  },
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) {
    return <div className="h-6 w-full" aria-hidden="true" />;
  }
  const w = 112;
  const h = 24;
  const pad = 2.5;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-full overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

interface HealthChartsProps {
  timeframe: HealthTimeframe;
  garmin: Record<string, GarminDayRecord>;
  weights: WeightEntry[];
  diaryEntries: DiaryEntry[];
  milestones?: HealthMilestone[];
  gentleView?: boolean;
  selectedMetric?: HealthKpiMetric;
  onSelectMetric?: (metric: HealthKpiMetric) => void;
}

export function HealthCharts({
  timeframe,
  garmin,
  weights,
  diaryEntries,
  milestones,
  gentleView = false,
  selectedMetric: controlledMetric,
  onSelectMetric,
}: HealthChartsProps) {
  const [internalMetric, setInternalMetric] = useState<HealthKpiMetric>('sleepHrs');
  const activeMetric = controlledMetric ?? internalMetric;
  const setActiveMetric = (m: HealthKpiMetric) => {
    setInternalMetric(m);
    onSelectMetric?.(m);
  };

  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const clipTopId = useId().replace(/:/g, '');
  const clipBotId = useId().replace(/:/g, '');

  const series = useMemo(
    () => buildHealthSeries(timeframe, garmin, weights, diaryEntries),
    [timeframe, garmin, weights, diaryEntries],
  );

  const baseline30 = useMemo(
    () => buildHealthSeries('30d', garmin, weights, diaryEntries),
    [garmin, weights, diaryEntries],
  );

  useEffect(() => {
    setActiveIdx(null);
  }, [timeframe, activeMetric]);

  const computeKpi = (metric: HealthKpiMetric) => {
    const vals = series
      .map((p) => p[metric])
      .filter((v): v is number => typeof v === 'number');
    const baseVals = baseline30
      .map((p) => p[metric])
      .filter((v): v is number => typeof v === 'number');
    const baseAvg = mean(baseVals);
    const periodAvg = mean(vals);

    if (metric === 'weightKg') {
      const latest = vals.length > 0 ? vals[vals.length - 1] : null;
      const first = vals.length > 1 ? vals[0] : null;
      const diff = latest !== null && first !== null ? latest - first : null;
      return {
        value: latest,
        baseline: baseAvg,
        deltaLabel:
          diff !== null
            ? `${diff > 0 ? '+' : ''}${diff.toFixed(1).replace('.', ',')} kg á tímabili`
            : vals.length === 1
              ? '1 vigtun skráð'
              : 'Engin gögn enn',
        trend: diff !== null ? (diff <= 0 ? 'down' : 'up') : null,
        spark: vals.slice(-16),
      };
    }

    const diffFromBase =
      periodAvg !== null && baseAvg !== null ? periodAvg - baseAvg : null;
    let deltaLabel = 'Engin gögn enn';
    if (periodAvg !== null) {
      if (timeframe === '30d' || diffFromBase === null || Math.abs(diffFromBase) < 0.05) {
        deltaLabel = `Grunngildi: ${KPI_META[metric].format(baseAvg ?? periodAvg)}`;
      } else {
        const sign = diffFromBase > 0 ? '+' : '';
        const formatted =
          metric === 'steps'
            ? `${sign}${Math.round(diffFromBase).toLocaleString('is-IS')}`
            : metric === 'hrvMs'
              ? `${sign}${Math.round(diffFromBase)} ms`
              : `${sign}${diffFromBase.toFixed(1).replace('.', ',')}`;
        deltaLabel = `${formatted} vs. 30d`;
      }
    }

    return {
      value: periodAvg,
      baseline: baseAvg,
      deltaLabel,
      trend: diffFromBase !== null ? (diffFromBase >= 0 ? 'up' : 'down') : null,
      spark: vals.slice(-16),
    };
  };

  if (series.length === 0) {
    return (
      <div className="hampa-card rounded-[24px] p-6 text-center text-xs text-[var(--text-secondary)]">
        Engin heilsugögn fundust fyrir valið tímabil. Samstilltu Garmin eða skráðu
        dagbók og þyngd til að sjá þróun.
      </div>
    );
  }

  const W = 400;
  const H1 = 138;
  const H2 = 112;
  const PAD = { top: 20, right: 16, bottom: 20, left: 38 };
  const plotW = W - PAD.left - PAD.right;
  const plotH1 = H1 - PAD.top - PAD.bottom;
  const plotH2 = H2 - PAD.top - PAD.bottom;

  const xFor = (i: number) =>
    series.length <= 1 ? PAD.left + plotW / 2 : PAD.left + (i / (series.length - 1)) * plotW;

  const labelIndices =
    series.length <= 5
      ? series.map((_, i) => i)
      : [
          0,
          Math.floor((series.length - 1) * 0.33),
          Math.floor((series.length - 1) * 0.66),
          series.length - 1,
        ];

  // Top panel calculations
  const meta = KPI_META[activeMetric];
  const activeVals = series
    .map((p) => p[activeMetric])
    .filter((v): v is number => typeof v === 'number');
  const activeKpi = computeKpi(activeMetric);

  let topMin = 0;
  let topMax = 10;
  if (activeVals.length > 0) {
    const rawMin = Math.min(...activeVals, activeKpi.baseline ?? activeVals[0]);
    const rawMax = Math.max(...activeVals, activeKpi.baseline ?? activeVals[0]);
    if (activeMetric === 'steps') {
      topMin = 0;
      topMax = Math.max(4000, Math.ceil((rawMax * 1.12) / 2000) * 2000);
    } else if (activeMetric === 'sleepHrs') {
      topMin = Math.max(0, Math.floor(rawMin - 0.8));
      topMax = Math.ceil(rawMax + 0.8);
    } else {
      const margin = Math.max(1, (rawMax - rawMin) * 0.22);
      topMin = Math.floor(rawMin - margin);
      topMax = Math.ceil(rawMax + margin);
    }
  }
  const topSpan = Math.max(0.1, topMax - topMin);
  const yTop = (v: number) => PAD.top + plotH1 - ((v - topMin) / topSpan) * plotH1;

  const topPath = buildLinePath(
    series.map((p, i) => {
      const v = p[activeMetric];
      return typeof v === 'number' ? { x: xFor(i), y: yTop(v) } : null;
    }),
  );

  // Mood bottom panel calculations
  const yMood = (v: number) => PAD.top + plotH2 - ((v - 1) / 4) * plotH2;
  const moodPath = buildLinePath(
    series.map((p, i) =>
      typeof p.moodAvg === 'number' ? { x: xFor(i), y: yMood(p.moodAvg) } : null,
    ),
  );

  // Milestones
  const visibleMilestones = (milestones ?? [])
    .map((m) => {
      const x = findMilestoneX(series, m.dateKey, xFor);
      return x !== null ? { milestone: m, x } : null;
    })
    .filter((item): item is { milestone: HealthMilestone; x: number } => item !== null)
    .sort((a, b) => a.x - b.x)
    .map((item, idx) => ({ ...item, labelY: idx % 2 === 0 ? 11 : 21 }));

  const activePoint = activeIdx !== null ? series[activeIdx] : null;
  const sliceW = series.length <= 1 ? plotW : plotW / (series.length - 1);
  const barWidth = Math.max(2, Math.min(18, (plotW / Math.max(1, series.length)) * 0.6));

  // Background shading for days with >= 7,500 steps in mood panel
  const shadeSteps = activeMetric === 'steps' || activeMetric === 'sleepHrs';

  return (
    <div className="space-y-4">
      {/* 2x2 Interactive KPI Cards */}
      <div className="grid grid-cols-2 gap-3">
        {(['sleepHrs', 'hrvMs', 'steps', 'weightKg'] as HealthKpiMetric[]).map(
          (metric) => {
            const kpi = computeKpi(metric);
            const selected = activeMetric === metric;
            return (
              <button
                key={metric}
                type="button"
                onClick={() => setActiveMetric(metric)}
                className={`hampa-card space-y-1.5 rounded-[22px] p-4 text-left transition-all ${
                  selected ? 'ring-1.5 ring-[var(--accent)]' : 'hover:opacity-90'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {KPI_META[metric].title}
                  </span>
                  {!gentleView && kpi.trend && (
                    <span className="text-xs font-semibold text-[var(--accent)]">
                      {kpi.trend === 'up' ? '↗' : '↘'}
                    </span>
                  )}
                </div>
                <div className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {gentleView
                    ? kpi.value !== null
                      ? 'Í jafnvægi'
                      : '–'
                    : kpi.value !== null
                      ? KPI_META[metric].format(kpi.value)
                      : '–'}
                </div>
                <Sparkline values={kpi.spark} />
                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                  {gentleView ? '7d þróun í baksýn' : kpi.deltaLabel}
                </div>
              </button>
            );
          },
        )}
      </div>

      {/* Synced Small Multiples (NO dual-axis) */}
      <section className="hampa-card space-y-3 rounded-[24px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Samstillt þróun
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {activePoint
                ? `${activePoint.label} · ${meta.title}: ${
                    typeof activePoint[activeMetric] === 'number'
                      ? meta.format(activePoint[activeMetric] as number)
                      : '–'
                  } · Líðan: ${
                    typeof activePoint.moodAvg === 'number'
                      ? `${activePoint.moodAvg.toFixed(1).replace('.', ',')}/5`
                      : '–'
                  }`
                : 'Sameiginlegur tímaás · snertu graf til að skoða dag'}
            </p>
          </div>
          {!gentleView && activeKpi.baseline !== null && (
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
              Grunngildi: {meta.format(activeKpi.baseline)}
            </span>
          )}
        </div>

        {/* Panel 1: Selected Health Metric */}
        <div>
          <div className="mb-1 text-xs font-medium text-[var(--text-primary)]">
            {meta.chartLabel}
          </div>
          <svg
            viewBox={`0 0 ${W} ${H1}`}
            className="h-auto w-full touch-pan-y select-none"
            role="img"
            aria-label={`Graf yfir ${meta.title}`}
            onMouseLeave={() => setActiveIdx(null)}
          >
            <defs>
              <clipPath id={clipTopId}>
                <rect x={PAD.left} y={PAD.top - 4} width={plotW} height={plotH1 + 8} />
              </clipPath>
            </defs>

            {[0, 0.5, 1].map((t) => {
              const y = PAD.top + plotH1 * (1 - t);
              const val = topMin + topSpan * t;
              return (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    y1={y}
                    x2={W - PAD.right}
                    y2={y}
                    stroke="var(--border)"
                    strokeDasharray="2 3"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--text-secondary)"
                  >
                    {meta.axisFormat(val)}
                  </text>
                </g>
              );
            })}

            {/* Personal 30d baseline line */}
            {!gentleView &&
              activeKpi.baseline !== null &&
              activeKpi.baseline >= topMin &&
              activeKpi.baseline <= topMax && (
                <line
                  x1={PAD.left}
                  y1={yTop(activeKpi.baseline)}
                  x2={W - PAD.right}
                  y2={yTop(activeKpi.baseline)}
                  stroke="var(--accent)"
                  strokeDasharray="4 4"
                  strokeWidth={1.25}
                  opacity={0.55}
                />
              )}

            {/* Milestone markers */}
            {visibleMilestones.map(({ milestone, x, labelY }) => (
              <g key={`m1-${milestone.dateKey}-${milestone.label}`}>
                <line
                  x1={x}
                  y1={PAD.top}
                  x2={x}
                  y2={PAD.top + plotH1}
                  stroke="#b45309"
                  strokeDasharray="4 3"
                  strokeWidth={1.2}
                />
                <text
                  x={Math.min(W - PAD.right - 2, Math.max(PAD.left + 2, x))}
                  y={labelY}
                  textAnchor={x > W - 110 ? 'end' : 'start'}
                  fontSize="10"
                  fontWeight="600"
                  fill="#b45309"
                >
                  {milestone.label}
                </text>
              </g>
            ))}

            <g clipPath={`url(#${clipTopId})`}>
              {activeMetric === 'steps' ? (
                series.map((p, i) => {
                  if (typeof p.steps !== 'number') return null;
                  const barH = Math.max(1, (p.steps / topSpan) * plotH1);
                  return (
                    <rect
                      key={`bar-${p.key}`}
                      x={xFor(i) - barWidth / 2}
                      y={PAD.top + plotH1 - barH}
                      width={barWidth}
                      height={barH}
                      rx={2}
                      fill="var(--accent)"
                      opacity={activeIdx === i ? 0.95 : 0.55}
                    />
                  );
                })
              ) : (
                <>
                  {topPath && (
                    <path
                      d={topPath}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {series.length <= 45 &&
                    series.map((p, i) => {
                      const v = p[activeMetric];
                      if (typeof v !== 'number') return null;
                      return (
                        <circle
                          key={`dot-${p.key}`}
                          cx={xFor(i)}
                          cy={yTop(v)}
                          r={activeIdx === i ? 4.5 : 2.5}
                          fill="var(--accent)"
                        />
                      );
                    })}
                </>
              )}
            </g>

            {/* Crosshair */}
            {activeIdx !== null && (
              <line
                x1={xFor(activeIdx)}
                y1={PAD.top}
                x2={xFor(activeIdx)}
                y2={PAD.top + plotH1}
                stroke="var(--text-secondary)"
                strokeDasharray="2 2"
                strokeWidth={1}
                opacity={0.6}
              />
            )}

            {/* Hit zones */}
            {series.map((p, i) => (
              <rect
                key={`hit1-${p.key}`}
                x={xFor(i) - sliceW / 2}
                y={PAD.top}
                width={sliceW}
                height={plotH1}
                fill="transparent"
                onMouseEnter={() => setActiveIdx(i)}
                onClick={() => setActiveIdx(activeIdx === i ? null : i)}
              />
            ))}
          </svg>
        </div>

        {/* Panel 2: Mood (1–5) on same X-axis */}
        <div className="border-t pt-3">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-primary)]">
              Líðan (1–5)
            </span>
            {shadeSteps && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--accent)]/20" />
                {activeMetric === 'steps' ? '8.000+ skref' : '7+ klst. svefn'}
              </span>
            )}
          </div>
          <svg
            viewBox={`0 0 ${W} ${H2}`}
            className="h-auto w-full touch-pan-y select-none"
            role="img"
            aria-label="Graf yfir líðan"
            onMouseLeave={() => setActiveIdx(null)}
          >
            <defs>
              <clipPath id={clipBotId}>
                <rect x={PAD.left} y={PAD.top - 4} width={plotW} height={plotH2 + 8} />
              </clipPath>
            </defs>

            {[1, 3, 5].map((lvl) => (
              <g key={lvl}>
                <line
                  x1={PAD.left}
                  y1={yMood(lvl)}
                  x2={W - PAD.right}
                  y2={yMood(lvl)}
                  stroke="var(--border)"
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
                <text
                  x={PAD.left - 6}
                  y={yMood(lvl) + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-secondary)"
                >
                  {lvl}
                </text>
              </g>
            ))}

            <g clipPath={`url(#${clipBotId})`}>
              {shadeSteps &&
                series.map((p, i) => {
                  const meets =
                    activeMetric === 'steps'
                      ? typeof p.steps === 'number' && p.steps >= 8000
                      : typeof p.sleepHrs === 'number' && p.sleepHrs >= 7;
                  if (!meets) return null;
                  const x = Math.max(PAD.left, xFor(i) - sliceW * 0.42);
                  const w = Math.min(sliceW * 0.84, W - PAD.right - x);
                  return (
                    <rect
                      key={`sh-${p.key}`}
                      x={x}
                      y={PAD.top}
                      width={Math.max(2, w)}
                      height={plotH2}
                      rx={3}
                      fill="var(--accent)"
                      opacity={0.14}
                    />
                  );
                })}

              {moodPath && (
                <path
                  d={moodPath}
                  fill="none"
                  stroke="#D48B3B"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {series.length <= 45 &&
                series.map((p, i) =>
                  typeof p.moodAvg === 'number' ? (
                    <circle
                      key={`md-${p.key}`}
                      cx={xFor(i)}
                      cy={yMood(p.moodAvg)}
                      r={activeIdx === i ? 4.5 : 2.5}
                      fill="#D48B3B"
                    />
                  ) : null,
                )}
            </g>

            {activeIdx !== null && (
              <line
                x1={xFor(activeIdx)}
                y1={PAD.top}
                x2={xFor(activeIdx)}
                y2={PAD.top + plotH2}
                stroke="var(--text-secondary)"
                strokeDasharray="2 2"
                strokeWidth={1}
                opacity={0.6}
              />
            )}

            {labelIndices.map((idx) => (
              <text
                key={`xl-${series[idx].key}`}
                x={xFor(idx)}
                y={H2 - 4}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-secondary)"
              >
                {series[idx].label}
              </text>
            ))}

            {series.map((p, i) => (
              <rect
                key={`hit2-${p.key}`}
                x={xFor(i) - sliceW / 2}
                y={PAD.top}
                width={sliceW}
                height={plotH2}
                fill="transparent"
                onMouseEnter={() => setActiveIdx(i)}
                onClick={() => setActiveIdx(activeIdx === i ? null : i)}
              />
            ))}
          </svg>
        </div>

        <p className="border-t pt-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Fylgni milli mælinga og líðanar er vísbending til skoðunar, ekki sönnun
          um orsök.
        </p>
      </section>
    </div>
  );
}
