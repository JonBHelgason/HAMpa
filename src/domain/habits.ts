import type {
  DiaryEntry,
  EveningHabitDef,
  GarminDayRecord,
  HabitPeriod,
} from '../db/schema';
import { formatShortIcelandicDate, shiftDateKey, toDateKey } from './dates';

export type HabitDayStatus = 'done' | 'skipped' | 'none';

export interface ResolvedHabitStatus {
  status: HabitDayStatus;
  autoLabel?: string;
  isAuto: boolean;
}

export function getHabitPeriod(
  habitDef: Pick<EveningHabitDef, 'period'>,
): HabitPeriod {
  return habitDef.period ?? 'evening';
}

export function formatAutoMetricLabel(
  metric: 'steps' | 'sleep_hrs',
  value: number,
): string {
  if (metric === 'steps') {
    return `Garmin · ${Math.round(value).toLocaleString('is-IS')} skref`;
  }
  return `Garmin · ${value.toFixed(1).replace('.', ',')} klst.`;
}

/**
 * Resolve a habit's status for a single day.
 * Checks the habit's primary period first, falling back to the other period
 * so moving a habit between morning and evening preserves history.
 * Manual answers (done / skipped / explicit false) always take precedence;
 * otherwise an optional Garmin autoRule marks the habit done when the threshold is met.
 */
export function resolveHabitDayStatus(
  habitDef: Pick<EveningHabitDef, 'id' | 'autoRule' | 'period'>,
  diaryEntry?: DiaryEntry,
  garminDay?: GarminDayRecord,
): ResolvedHabitStatus {
  const period = getHabitPeriod(habitDef);
  const primaryList =
    period === 'morning'
      ? diaryEntry?.morning?.habits
      : diaryEntry?.evening?.habits;
  const fallbackList =
    period === 'morning'
      ? diaryEntry?.evening?.habits
      : diaryEntry?.morning?.habits;
  const saved =
    primaryList?.find((h) => h.habitId === habitDef.id) ??
    fallbackList?.find((h) => h.habitId === habitDef.id);

  if (saved) {
    if (saved.skipped) {
      return { status: 'skipped', isAuto: false };
    }
    if (saved.answer === true) {
      return { status: 'done', isAuto: false };
    }
    if (saved.answer === false) {
      return { status: 'none', isAuto: false };
    }
  }

  const rule = habitDef.autoRule;
  if (rule && garminDay) {
    const rawVal =
      rule.metric === 'steps' ? garminDay.steps : garminDay.sleep_hrs;
    if (typeof rawVal === 'number' && rawVal >= rule.minValue) {
      return {
        status: 'done',
        isAuto: true,
        autoLabel: formatAutoMetricLabel(rule.metric, rawVal),
      };
    }
  }

  return { status: 'none', isAuto: false };
}

/**
 * Loop Habit Tracker-inspired exponential smoothing strength score (0–100).
 * - 'done' strengthens the score
 * - 'skipped' keeps the score unchanged (no streak penalty)
 * - 'none' gently decays the score
 */
export function computeHabitStrength(
  habitDef: Pick<EveningHabitDef, 'id' | 'autoRule' | 'period'>,
  diaryEntries: DiaryEntry[],
  garmin: Record<string, GarminDayRecord>,
  todayKey: string = toDateKey(),
  days = 60,
): number {
  const byDate = new Map(diaryEntries.map((d) => [d.dateKey, d]));
  const multiplier = Math.pow(0.5, 1 / 14); // 14-day half-life (gentle & forgiving)

  // Start checking from the earliest logged day inside window so brand-new habits don't sit at 0 unnecessarily
  const startKey = shiftDateKey(todayKey, -(days - 1));
  let firstActiveIdx = -1;
  const statuses: HabitDayStatus[] = [];

  for (let i = 0; i < days; i++) {
    const dk = shiftDateKey(startKey, i);
    const resolved = resolveHabitDayStatus(habitDef, byDate.get(dk), garmin[dk]);
    statuses.push(resolved.status);
    if (firstActiveIdx === -1 && resolved.status !== 'none') {
      firstActiveIdx = i;
    }
  }

  if (firstActiveIdx === -1) return 0;

  let score = 0;
  for (let i = firstActiveIdx; i < days; i++) {
    const st = statuses[i];
    if (st === 'skipped') continue;
    if (st === 'done') {
      score = score * multiplier + (1 - multiplier) * 1;
    } else {
      // Skip penalizing today if it's still open and unlogged
      if (i === days - 1) continue;
      score = score * multiplier;
    }
  }

  return Math.round(Math.max(0, Math.min(1, score)) * 100);
}

export interface HabitHeatmapDay {
  dateKey: string;
  ratio: number; // 0..1 completed of non-skipped habits
  doneCount: number;
  skippedCount: number;
  totalActive: number;
}

export function computeHabitHeatmap(
  activeHabits: EveningHabitDef[],
  diaryEntries: DiaryEntry[],
  garmin: Record<string, GarminDayRecord>,
  todayKey: string = toDateKey(),
  days = 35,
): HabitHeatmapDay[] {
  const byDate = new Map(diaryEntries.map((d) => [d.dateKey, d]));
  const startKey = shiftDateKey(todayKey, -(days - 1));
  const out: HabitHeatmapDay[] = [];

  for (let i = 0; i < days; i++) {
    const dk = shiftDateKey(startKey, i);
    const diary = byDate.get(dk);
    const g = garmin[dk];
    let doneCount = 0;
    let skippedCount = 0;

    for (const h of activeHabits) {
      const res = resolveHabitDayStatus(h, diary, g);
      if (res.status === 'done') doneCount += 1;
      else if (res.status === 'skipped') skippedCount += 1;
    }

    const denom = Math.max(1, activeHabits.length - skippedCount);
    out.push({
      dateKey: dk,
      ratio: activeHabits.length === 0 ? 0 : Math.min(1, doneCount / denom),
      doneCount,
      skippedCount,
      totalActive: activeHabits.length,
    });
  }

  return out;
}

/**
 * Append a dated memory line to docs/saga-min.md under a `## Minningar` section.
 */
export function appendMemoryToStory(
  existingMarkdown: string | undefined,
  memoryText: string,
  dateKey: string,
  timeLabel?: string,
): string {
  const trimmedMemory = memoryText.trim().replace(/\r?\n+/g, ' ');
  if (!trimmedMemory) return existingMarkdown ?? '';

  const year = dateKey.slice(0, 4);
  const stamp = `${formatShortIcelandicDate(dateKey)} ${year}${timeLabel ? ` · kl. ${timeLabel}` : ''}`;
  const bullet = `- **${stamp}:** ${trimmedMemory}`;

  const base = (existingMarkdown ?? '').trimEnd();
  if (!base) {
    return `# Saga mín\n\n## Minningar\n\n${bullet}\n`;
  }

  const headingRegex = /^##\s+Minningar\s*$/m;
  const match = headingRegex.exec(base);
  if (!match) {
    return `${base}\n\n## Minningar\n\n${bullet}\n`;
  }

  // Insert right at the end of the `## Minningar` section (before the next `## ` heading, or EOF)
  const afterHeadingIdx = match.index + match[0].length;
  const rest = base.slice(afterHeadingIdx);
  const nextSectionMatch = /\n##\s+/.exec(rest);

  if (!nextSectionMatch) {
    return `${base}\n${bullet}\n`;
  }

  const insertAt = afterHeadingIdx + nextSectionMatch.index;
  const before = base.slice(0, insertAt).trimEnd();
  const after = base.slice(insertAt);
  return `${before}\n${bullet}\n${after}`;
}
