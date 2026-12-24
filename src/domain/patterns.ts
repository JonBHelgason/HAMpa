import { getDistortionById } from '../data/distortions';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../data/emotionWheel';
import type { QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { getMondayOfWeek, shiftDateKey, toDateKey } from './dates';

export type PatternTimeRange = '7d' | '30d' | 'all';

export function filterByTimeRange<T extends { dateKey: string }>(
  items: T[],
  range: PatternTimeRange,
  now: Date = new Date(),
): T[] {
  if (range === 'all') return items;
  const todayKey = toDateKey(now);
  const daysBack = range === '7d' ? 6 : 29;
  const cutoffKey = shiftDateKey(todayKey, -daysBack);
  return items.filter(
    (item) => item.dateKey >= cutoffKey && item.dateKey <= todayKey,
  );
}

export interface TagEmotionInsight {
  emotionId: string;
  label: string;
  coreId: string;
  ringColor: string;
  count: number;
  avgIntensity: number;
}

export interface TagPattern {
  tag: string;
  count: number;
  topEmotions: TagEmotionInsight[];
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeTagPatterns(records: ThoughtRecord[]): TagPattern[] {
  const byTag = new Map<
    string,
    {
      count: number;
      emotions: Map<string, { count: number; totalIntensity: number }>;
    }
  >();

  for (const record of records) {
    for (const tag of record.situation.tags) {
      let bucket = byTag.get(tag);
      if (!bucket) {
        bucket = { count: 0, emotions: new Map() };
        byTag.set(tag, bucket);
      }
      bucket.count += 1;

      for (const em of record.emotions) {
        const prev = bucket.emotions.get(em.emotionId) ?? {
          count: 0,
          totalIntensity: 0,
        };
        prev.count += 1;
        prev.totalIntensity += normalizeIntensityTo10(em.intensityBefore);
        bucket.emotions.set(em.emotionId, prev);
      }
    }
  }

  const results: TagPattern[] = [];
  for (const [tag, data] of byTag.entries()) {
    const topEmotions: TagEmotionInsight[] = [];
    for (const [emotionId, stat] of data.emotions.entries()) {
      const display = resolveEmotionDisplay(emotionId);
      topEmotions.push({
        emotionId,
        label: display.label,
        coreId: display.groupKey,
        ringColor: display.ringColor,
        count: stat.count,
        avgIntensity: round1(stat.totalIntensity / stat.count),
      });
    }
    topEmotions.sort(
      (a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity,
    );
    results.push({
      tag,
      count: data.count,
      topEmotions: topEmotions.slice(0, 4),
    });
  }

  results.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'is'));
  return results;
}

export interface WeeklyCountBar {
  weekStartKey: string;
  label: string;
  thoughtsCount: number;
  moodsCount: number;
  total: number;
}

export function computeWeeklyCounts(
  records: ThoughtRecord[],
  moods: QuickMoodEntry[],
  now: Date = new Date(),
  weekCount = 8,
): WeeklyCountBar[] {
  const currentMondayKey = toDateKey(getMondayOfWeek(now));
  const buckets = new Map<string, WeeklyCountBar>();

  for (let i = weekCount - 1; i >= 0; i--) {
    const weekStartKey = shiftDateKey(currentMondayKey, -i * 7);
    const [, mm, dd] = weekStartKey.split('-');
    buckets.set(weekStartKey, {
      weekStartKey,
      label: `${Number(dd)}.${Number(mm)}.`,
      thoughtsCount: 0,
      moodsCount: 0,
      total: 0,
    });
  }

  for (const r of records) {
    const d = new Date(`${r.dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime())) continue;
    const wk = toDateKey(getMondayOfWeek(d));
    const bucket = buckets.get(wk);
    if (!bucket) continue;
    bucket.thoughtsCount += 1;
    bucket.total += 1;
  }

  for (const m of moods) {
    const d = new Date(`${m.dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime())) continue;
    const wk = toDateKey(getMondayOfWeek(d));
    const bucket = buckets.get(wk);
    if (!bucket) continue;
    bucket.moodsCount += 1;
    bucket.total += 1;
  }

  return Array.from(buckets.values());
}

export interface TopEmotionBar {
  emotionId: string;
  label: string;
  ringColor: string;
  count: number;
  avgIntensity: number;
}

export function computeTopEmotions(
  records: ThoughtRecord[],
  moods: QuickMoodEntry[],
  limit = 10,
): TopEmotionBar[] {
  const stats = new Map<string, { count: number; totalIntensity: number }>();

  const add = (emotionId: string, intensity: number) => {
    const prev = stats.get(emotionId) ?? { count: 0, totalIntensity: 0 };
    prev.count += 1;
    prev.totalIntensity += normalizeIntensityTo10(intensity);
    stats.set(emotionId, prev);
  };

  for (const r of records) {
    for (const em of r.emotions) {
      add(em.emotionId, em.intensityBefore);
    }
  }
  for (const m of moods) {
    for (const em of m.emotions) {
      add(em.emotionId, em.intensity);
    }
  }

  const out: TopEmotionBar[] = [];
  for (const [emotionId, st] of stats.entries()) {
    const display = resolveEmotionDisplay(emotionId);
    out.push({
      emotionId,
      label: display.label,
      ringColor: display.ringColor,
      count: st.count,
      avgIntensity: round1(st.totalIntensity / st.count),
    });
  }

  out.sort((a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity);
  return out.slice(0, limit);
}

export interface DistortionPattern {
  distortionId: string;
  name: string;
  count: number;
  percentage: number;
}

export function computeDistortionPatterns(
  records: ThoughtRecord[],
): DistortionPattern[] {
  const counts = new Map<string, number>();
  let totalSelections = 0;

  for (const record of records) {
    for (const group of record.thoughtGroups) {
      for (const id of group.distortionIds) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
        totalSelections += 1;
      }
    }
  }

  if (totalSelections === 0) return [];

  const results: DistortionPattern[] = [];
  for (const [distortionId, count] of counts.entries()) {
    const def = getDistortionById(distortionId);
    results.push({
      distortionId,
      name: def?.name ?? distortionId,
      count,
      percentage: Math.round((count / totalSelections) * 100),
    });
  }

  results.sort((a, b) => b.count - a.count);
  return results;
}

export interface ReappraisalComparison {
  beliefCount: number;
  avgBeliefBefore: number | null;
  avgBeliefAfter: number | null;
  beliefDelta: number | null;
  beliefImprovedPct: number | null;
  emotionCount: number;
  avgEmotionBefore: number | null;
  avgEmotionAfter: number | null;
  emotionDelta: number | null;
  emotionImprovedPct: number | null;
}

export function computeReappraisalComparison(
  records: ThoughtRecord[],
): ReappraisalComparison {
  const eligible = records.filter(
    (r) => r.status === 'completed' && !r.reappraisalSkipped,
  );

  let beliefSumBefore = 0;
  let beliefSumAfter = 0;
  let beliefCount = 0;
  let beliefImproved = 0;

  let emotionSumBefore = 0;
  let emotionSumAfter = 0;
  let emotionCount = 0;
  let emotionImproved = 0;

  for (const record of eligible) {
    const activeGroupIds = new Set(
      record.thoughts
        .filter((t) => t.text.trim().length > 0)
        .map((t) => t.groupId),
    );
    for (const group of record.thoughtGroups) {
      if (!activeGroupIds.has(group.id)) continue;
      if (typeof group.beliefAfter !== 'number') continue;
      beliefSumBefore += group.beliefBefore;
      beliefSumAfter += group.beliefAfter;
      beliefCount += 1;
      if (group.beliefAfter < group.beliefBefore) {
        beliefImproved += 1;
      }
    }

    for (const em of record.emotions) {
      if (typeof em.intensityAfter !== 'number') continue;
      const before = normalizeIntensityTo10(em.intensityBefore);
      const after = normalizeIntensityTo10(em.intensityAfter);
      emotionSumBefore += before;
      emotionSumAfter += after;
      emotionCount += 1;
      if (after < before) {
        emotionImproved += 1;
      }
    }
  }

  const avgBeliefBefore =
    beliefCount > 0 ? Math.round(beliefSumBefore / beliefCount) : null;
  const avgBeliefAfter =
    beliefCount > 0 ? Math.round(beliefSumAfter / beliefCount) : null;
  const avgEmotionBefore =
    emotionCount > 0 ? round1(emotionSumBefore / emotionCount) : null;
  const avgEmotionAfter =
    emotionCount > 0 ? round1(emotionSumAfter / emotionCount) : null;

  return {
    beliefCount,
    avgBeliefBefore,
    avgBeliefAfter,
    beliefDelta:
      avgBeliefBefore !== null && avgBeliefAfter !== null
        ? avgBeliefAfter - avgBeliefBefore
        : null,
    beliefImprovedPct:
      beliefCount > 0 ? Math.round((beliefImproved / beliefCount) * 100) : null,
    emotionCount,
    avgEmotionBefore,
    avgEmotionAfter,
    emotionDelta:
      avgEmotionBefore !== null && avgEmotionAfter !== null
        ? round1(avgEmotionAfter - avgEmotionBefore)
        : null,
    emotionImprovedPct:
      emotionCount > 0
        ? Math.round((emotionImproved / emotionCount) * 100)
        : null,
  };
}
