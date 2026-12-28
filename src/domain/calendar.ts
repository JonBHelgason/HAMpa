import { normalizeIntensityTo10, resolveEmotionDisplay } from '../data/emotionWheel';
import type { QuickMoodEntry, ThoughtRecord } from '../db/schema';

export interface DayEmotionSegment {
  coreId: string;
  label: string;
  ringColor: string;
  wheelFill: string;
  totalIntensity: number;
  ratio: number;
}

/**
 * Computes the proportional emotion mix for a single calendar day.
 * Supports wheel nodes, Mood Meter quadrant words, and custom emotions.
 */
export function computeDayEmotionBlend(
  thoughtRecords: ThoughtRecord[],
  quickMoods: QuickMoodEntry[],
  dateKey: string,
): DayEmotionSegment[] {
  const totals = new Map<string, number>();
  const rawCounts = new Map<string, number>();
  const meta = new Map<
    string,
    { label: string; ringColor: string; wheelFill: string }
  >();

  const addSample = (emotionId: string, intensity: number) => {
    const resolved = resolveEmotionDisplay(emotionId);
    const key = resolved.groupKey;
    const clamped = normalizeIntensityTo10(intensity);
    totals.set(key, (totals.get(key) ?? 0) + clamped);
    rawCounts.set(key, (rawCounts.get(key) ?? 0) + 1);
    if (!meta.has(key)) {
      meta.set(key, {
        label: resolved.groupLabel,
        ringColor: resolved.ringColor,
        wheelFill: resolved.wheelFill,
      });
    }
  };

  for (const record of thoughtRecords) {
    if (record.dateKey !== dateKey) continue;
    for (const em of record.emotions) {
      addSample(em.emotionId, em.intensityBefore);
    }
  }

  for (const mood of quickMoods) {
    if (mood.dateKey !== dateKey) continue;
    for (const em of mood.emotions) {
      addSample(em.emotionId, em.intensity);
    }
  }

  if (rawCounts.size === 0) return [];

  const sumIntensity = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  const useCountsFallback = sumIntensity === 0;
  const denominator = useCountsFallback
    ? Array.from(rawCounts.values()).reduce((a, b) => a + b, 0)
    : sumIntensity;

  const segments: DayEmotionSegment[] = [];
  for (const [groupKey, count] of rawCounts.entries()) {
    const value = useCountsFallback ? count : (totals.get(groupKey) ?? 0);
    if (value <= 0) continue;
    const info = meta.get(groupKey);
    if (!info) continue;
    segments.push({
      coreId: groupKey,
      label: info.label,
      ringColor: info.ringColor,
      wheelFill: info.wheelFill,
      totalIntensity: totals.get(groupKey) ?? 0,
      ratio: value / denominator,
    });
  }

  segments.sort((a, b) => b.ratio - a.ratio);
  return segments;
}
