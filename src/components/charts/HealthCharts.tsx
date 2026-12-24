import { useMemo, useState } from 'react';
import type {
  DiaryEntry,
  GarminDayRecord,
  HealthMilestone,
  WeightEntry,
} from '../../db/schema';
import { getMondayOfWeek, shiftDateKey, toDateKey } from '../../domain/dates';

export type HealthTimeframe = '7d' | '30d' | '90d' | '1y' | '6y';

interface AggregatedPoint {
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

  const bucketFn = (dk: string): { key: string; label: string } => {
    if (timeframe === '1y') {
      const monday = toDateKey(getMondayOfWeek(new Date(`${dk}T12:00:00`)));
      const [, mm, dd] = monday.split('-');
      return { key: monday, label: `${Number(dd)}.${Number(mm)}.` };
    }
    if (timeframe === '6y') {
      const ym = dk.slice(0, 7);
      const [yy, mm] = ym.split('-');
      return { key: ym, label: `${Number(mm)}/${yy.slice(2)}` };
    }
    const [, mm, dd] = dk.split('-');
    return { key: dk, label: `${Number(dd)}.${Number(mm)}.` };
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
    const { key, label } = bucketFn(dk);
    let b = buckets.get(key);
    if (!b) {
      b = {
        label,
        startDate: dk,
        endDate: dk,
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

function findMilestoneX(
  series: AggregatedPoint[],
  milestoneDate: string,
  xForIndex: (i: number) => number,
): number | null {
  const idx = series.findIndex(
    (p) => p.startDate <= milestoneDate && p.endDate >= milestoneDate,
  );
  if (idx >= 0) return xForIndex(idx);
  return null;
}

type GarminMetricKey = 'sleepHrs' | 'hrvMs' | 'bbHigh' | 'sleepScore';
type MoodMetricKey = 'moodAvg' | 'energyAvg' | 'interestAvg';

const GARMIN_META: Record<
  GarminMetricKey,
  { label: string; color: string; unit: string; min?: number; max?: number }
> = {
  sleepHrs: { label: 'Svefn (klst.)', color: '#3b82f6', unit: 'klst.', min: 3, max: 11 },
  hrvMs: { label: 'HRV (ms)', color: '#8b5cf6', unit: 'ms' },
  bbHigh: { label: 'Body Battery', color: '#0ea5e9', unit: '', min: 0, max: 100 },
  sleepScore: { label: 'Svefnstig', color: '#6366f1', unit: '', min: 0, max: 100 },
};

const MOOD_META: Record<MoodMetricKey, { label: string; color: string }> = {
  moodAvg: { label: 'Líðan (1–5)', color: '#496a59' },
  energyAvg: { label: 'Orka (1–5)', color: '#d97706' },
  interestAvg: { label: 'Áhugi/gleði (1–5)', color: '#e11d48' },
};

interface HealthChartsProps {
  timeframe: HealthTimeframe;
  garmin: Record<string, GarminDayRecord>;
  weights: WeightEntry[];
  diaryEntries: DiaryEntry[];
  milestones?: HealthMilestone[];
}

export function HealthCharts({
  timeframe,
  garmin,
  weights,
  diaryEntries,
  milestones = [],
}: HealthChartsProps) {
  const [garminMetric, setGarminMetric] = useState<GarminMetricKey>('sleepHrs');
  const [moodMetric, setMoodMetric] = useState<MoodMetricKey>('moodAvg');
  const [activeIdx1, setActiveIdx1] = useState<number | null>(null);
  const [activeIdx2, setActiveIdx2] = useState<number | null>(null);

  const series = useMemo(
    () => buildHealthSeries(timeframe, garmin, weights, diaryEntries),
    [timeframe, garmin, weights, diaryEntries],
  );

  const primaryMilestone = useMemo(
    () =>
      milestones.find((m) => m.type === 'medication') ??
      milestones[milestones.length - 1] ??
      null,
    [milestones],
  );

  const W = 560;
  const H = 210;
  const PAD = { top: 22, right: 38, bottom: 26, left: 38 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const xFor = (i: number) =>
    series.length <= 1
      ? PAD.left + plotW / 2
      : PAD.left + (i / (series.length - 1)) * plotW;

  // Chart 1 calculations
  const gMeta = GARMIN_META[garminMetric];
  const mMeta = MOOD_META[moodMetric];
  const gVals = series
    .map((p) => p[garminMetric])
    .filter((v): v is number => typeof v === 'number');
  const gMin = gMeta.min ?? (gVals.length ? Math.floor(Math.min(...gVals) * 0.9) : 0);
  const gMax = gMeta.max ?? (gVals.length ? Math.ceil(Math.max(...gVals) * 1.1) : 100);
  const gSpan = Math.max(1, gMax - gMin);

  const yGarmin = (v: number) => PAD.top + plotH - ((v - gMin) / gSpan) * plotH;
  const yMood = (v: number) => PAD.top + plotH - ((v - 1) / 4) * plotH;

  const garminPath = buildLinePath(
    series.map((p, i) => {
      const val = p[garminMetric];
      return typeof val === 'number' ? { x: xFor(i), y: yGarmin(val) } : null;
    }),
  );
  const moodPath = buildLinePath(
    series.map((p, i) => {
      const val = p[moodMetric];
      return typeof val === 'number' ? { x: xFor(i), y: yMood(val) } : null;
    }),
  );

  // Chart 2 calculations (steps + weight)
  const stepVals = series
    .map((p) => p.steps)
    .filter((v): v is number => typeof v === 'number');
  const stepMax = stepVals.length ? Math.max(6000, Math.max(...stepVals) * 1.15) : 10000;

  const weightVals = series
    .map((p) => p.weightKg)
    .filter((v): v is number => typeof v === 'number');
  const wMin = weightVals.length ? Math.floor(Math.min(...weightVals) - 2) : 80;
  const wMax = weightVals.length ? Math.ceil(Math.max(...weightVals) + 2) : 120;
  const wSpan = Math.max(1, wMax - wMin);

  const yWeight = (v: number) => PAD.top + plotH - ((v - wMin) / wSpan) * plotH;
  const weightPath = buildLinePath(
    series.map((p, i) =>
      typeof p.weightKg === 'number'
        ? { x: xFor(i), y: yWeight(p.weightKg) }
        : null,
    ),
  );

  const milestoneX = primaryMilestone
    ? findMilestoneX(series, primaryMilestone.dateKey, xFor)
    : null;

  const barWidth =
    series.length > 0 ? Math.max(2, Math.min(18, (plotW / series.length) * 0.65)) : 8;

  const labelIndices = useMemo(() => {
    if (series.length <= 5) return series.map((_, i) => i);
    const idxs: number[] = [];
    const step = Math.max(1, Math.floor((series.length - 1) / 4));
    for (let i = 0; i < series.length; i += step) idxs.push(i);
    if (idxs[idxs.length - 1] !== series.length - 1) idxs.push(series.length - 1);
    return idxs;
  }, [series]);

  const active1 = activeIdx1 !== null ? series[activeIdx1] : series[series.length - 1];
  const active2 = activeIdx2 !== null ? series[activeIdx2] : series[series.length - 1];

  const avgSteps = mean(stepVals);
  const latestWeight = weightVals.length > 0 ? weightVals[weightVals.length - 1] : null;
  const firstWeight = weightVals.length > 0 ? weightVals[0] : null;
  const weightDiff =
    latestWeight !== null && firstWeight !== null
      ? Math.round((latestWeight - firstWeight) * 10) / 10
      : null;

  if (series.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)]">
        Engin heilsugögn á þessu tímabili. Tengdu GitHub í Stillingum til að sækja Garmin- og þyngdargögn.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Chart 1: Sleep/HRV/BB vs Mood/Energy/Interest */}
      <section className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Svefn / endurheimt vs. líðan
          </h2>
          {active1 && (
            <div className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
              {active1.label}:{' '}
              <span style={{ color: gMeta.color }} className="font-semibold">
                {typeof active1[garminMetric] === 'number'
                  ? `${active1[garminMetric]!.toFixed(garminMetric === 'sleepHrs' ? 1 : 0)}${gMeta.unit ? ` ${gMeta.unit}` : ''}`
                  : '–'}
              </span>
              {' · '}
              <span style={{ color: mMeta.color }} className="font-semibold">
                {typeof active1[moodMetric] === 'number'
                  ? `${active1[moodMetric]!.toFixed(1)}/5`
                  : '–'}
              </span>
            </div>
          )}
        </div>

        {/* Toggle chips */}
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(GARMIN_META) as GarminMetricKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setGarminMetric(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                garminMetric === key
                  ? 'border-transparent text-white'
                  : 'bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={
                garminMetric === key
                  ? { backgroundColor: GARMIN_META[key].color }
                  : undefined
              }
            >
              {GARMIN_META[key].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(MOOD_META) as MoodMetricKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setMoodMetric(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                moodMetric === key
                  ? 'border-transparent text-white'
                  : 'bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={
                moodMetric === key
                  ? { backgroundColor: MOOD_META[key].color }
                  : undefined
              }
            >
              {MOOD_META[key].label}
            </button>
          ))}
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none"
          role="img"
          aria-label="Línurit yfir svefn og endurheimt samanborið við líðan"
          onMouseLeave={() => setActiveIdx1(null)}
        >
          {/* Horizontal gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = PAD.top + plotH * (1 - t);
            const leftVal = gMin + gSpan * t;
            const rightVal = 1 + 4 * t;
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
                  fill={gMeta.color}
                >
                  {garminMetric === 'sleepHrs' ? leftVal.toFixed(1) : Math.round(leftVal)}
                </text>
                <text
                  x={W - PAD.right + 6}
                  y={y + 3}
                  textAnchor="start"
                  fontSize="10"
                  fill={mMeta.color}
                >
                  {rightVal.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Bupropion milestone line */}
          {milestoneX !== null && primaryMilestone && (
            <g>
              <line
                x1={milestoneX}
                y1={PAD.top}
                x2={milestoneX}
                y2={PAD.top + plotH}
                stroke="#b45309"
                strokeDasharray="4 3"
                strokeWidth={1.5}
              />
              <text
                x={Math.min(W - PAD.right - 2, Math.max(PAD.left + 2, milestoneX))}
                y={PAD.top - 6}
                textAnchor={milestoneX > W - 110 ? 'end' : 'start'}
                fontSize="10"
                fontWeight="700"
                fill="#b45309"
              >
                {primaryMilestone.label}
              </text>
            </g>
          )}

          {/* Lines */}
          {garminPath && (
            <path
              d={garminPath}
              fill="none"
              stroke={gMeta.color}
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {moodPath && (
            <path
              d={moodPath}
              fill="none"
              stroke={mMeta.color}
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Points when sparse */}
          {series.length <= 35 &&
            series.map((p, i) => {
              const x = xFor(i);
              const gv = p[garminMetric];
              const mv = p[moodMetric];
              return (
                <g key={p.key}>
                  {typeof gv === 'number' && (
                    <circle cx={x} cy={yGarmin(gv)} r={activeIdx1 === i ? 4.5 : 2.5} fill={gMeta.color} />
                  )}
                  {typeof mv === 'number' && (
                    <circle cx={x} cy={yMood(mv)} r={activeIdx1 === i ? 4.5 : 2.5} fill={mMeta.color} />
                  )}
                </g>
              );
            })}

          {/* X-axis labels */}
          {labelIndices.map((idx) => (
            <text
              key={series[idx].key}
              x={xFor(idx)}
              y={H - 6}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-secondary)"
            >
              {series[idx].label}
            </text>
          ))}

          {/* Interactive hit zones */}
          {series.map((p, i) => {
            const x = xFor(i);
            const sliceW = series.length <= 1 ? plotW : plotW / (series.length - 1);
            return (
              <rect
                key={`hit-${p.key}`}
                x={x - sliceW / 2}
                y={PAD.top}
                width={sliceW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setActiveIdx1(i)}
                onClick={() => setActiveIdx1(activeIdx1 === i ? null : i)}
              />
            );
          })}
        </svg>
      </section>

      {/* Chart 2: Steps + Weight */}
      <section className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Skref og þyngd
          </h2>
          {active2 && (
            <div className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
              {active2.label}:{' '}
              <span className="font-semibold text-[var(--accent)]">
                {typeof active2.steps === 'number'
                  ? `${Math.round(active2.steps).toLocaleString('is-IS')} skr.`
                  : '–'}
              </span>
              {' · '}
              <span className="font-semibold text-[#d97706]">
                {typeof active2.weightKg === 'number'
                  ? `${active2.weightKg.toFixed(1)} kg`
                  : '–'}
              </span>
            </div>
          )}
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[var(--bg-page)] p-2">
            <div className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">
              Meðalskref
            </div>
            <div className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {avgSteps !== null ? Math.round(avgSteps).toLocaleString('is-IS') : '–'}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-page)] p-2">
            <div className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">
              Nýjasta þyngd
            </div>
            <div className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {latestWeight !== null ? `${latestWeight.toFixed(1)} kg` : '–'}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-page)] p-2">
            <div className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">
              Breyting
            </div>
            <div className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {weightDiff !== null
                ? `${weightDiff > 0 ? '+' : ''}${weightDiff.toFixed(1)} kg`
                : '–'}
            </div>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none"
          role="img"
          aria-label="Súlu- og línurit yfir skref og þyngd"
          onMouseLeave={() => setActiveIdx2(null)}
        >
          {[0, 0.5, 1].map((t) => {
            const y = PAD.top + plotH * (1 - t);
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
                  fill="var(--accent)"
                >
                  {`${Math.round((stepMax * t) / 1000)}k`}
                </text>
                {weightVals.length > 0 && (
                  <text
                    x={W - PAD.right + 6}
                    y={y + 3}
                    textAnchor="start"
                    fontSize="10"
                    fill="#d97706"
                  >
                    {Math.round(wMin + wSpan * t)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Step bars */}
          {series.map((p, i) => {
            if (typeof p.steps !== 'number') return null;
            const barH = Math.max(1, (p.steps / stepMax) * plotH);
            const x = xFor(i) - barWidth / 2;
            const y = PAD.top + plotH - barH;
            return (
              <rect
                key={`step-${p.key}`}
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={2}
                fill="var(--accent)"
                opacity={activeIdx2 === i ? 0.95 : 0.45}
              />
            );
          })}

          {/* Milestone line */}
          {milestoneX !== null && primaryMilestone && (
            <g>
              <line
                x1={milestoneX}
                y1={PAD.top}
                x2={milestoneX}
                y2={PAD.top + plotH}
                stroke="#b45309"
                strokeDasharray="4 3"
                strokeWidth={1.5}
              />
              <text
                x={Math.min(W - PAD.right - 2, Math.max(PAD.left + 2, milestoneX))}
                y={PAD.top - 6}
                textAnchor={milestoneX > W - 110 ? 'end' : 'start'}
                fontSize="10"
                fontWeight="700"
                fill="#b45309"
              >
                {primaryMilestone.label}
              </text>
            </g>
          )}

          {/* Weight line */}
          {weightPath && (
            <path
              d={weightPath}
              fill="none"
              stroke="#d97706"
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {series.map((p, i) =>
            typeof p.weightKg === 'number' && series.length <= 45 ? (
              <circle
                key={`wt-${p.key}`}
                cx={xFor(i)}
                cy={yWeight(p.weightKg)}
                r={activeIdx2 === i ? 4.5 : 2.5}
                fill="#d97706"
              />
            ) : null,
          )}

          {labelIndices.map((idx) => (
            <text
              key={`xl2-${series[idx].key}`}
              x={xFor(idx)}
              y={H - 6}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-secondary)"
            >
              {series[idx].label}
            </text>
          ))}

          {series.map((p, i) => {
            const x = xFor(i);
            const sliceW = series.length <= 1 ? plotW : plotW / (series.length - 1);
            return (
              <rect
                key={`hit2-${p.key}`}
                x={x - sliceW / 2}
                y={PAD.top}
                width={sliceW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setActiveIdx2(i)}
                onClick={() => setActiveIdx2(activeIdx2 === i ? null : i)}
              />
            );
          })}
        </svg>
      </section>
    </div>
  );
}
