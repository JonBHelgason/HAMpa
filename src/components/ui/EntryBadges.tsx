import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../../data/emotionWheel';
import type { GarminDayRecord, ThoughtRecord, WeightEntry } from '../../db/schema';

export function ThoughtStatusBadge({ record }: { record: ThoughtRecord }) {
  if (record.status === 'draft') {
    return (
      <span className="rounded-full border bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
        Uppkast
      </span>
    );
  }
  if (record.status === 'incomplete') {
    return (
      <span
        className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
        style={{
          backgroundColor: 'var(--warning-bg)',
          color: 'var(--warning-text)',
          borderColor: 'var(--warning-border)',
        }}
      >
        Óklárað
      </span>
    );
  }
  if (record.reappraisalSkipped) {
    return (
      <span className="rounded-full border bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
        Endurmati sleppt
      </span>
    );
  }
  return (
    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
      Lokið
    </span>
  );
}

export interface EmotionPillItem {
  id?: string;
  emotionId: string;
  intensity: number;
  intensityAfter?: number;
}

export function EmotionPills({
  emotions,
  max,
  showAfter = false,
}: {
  emotions: EmotionPillItem[];
  max?: number;
  showAfter?: boolean;
}) {
  if (emotions.length === 0) return null;
  const visible = typeof max === 'number' ? emotions.slice(0, max) : emotions;
  const overflow =
    typeof max === 'number' && emotions.length > max ? emotions.length - max : 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {visible.map((em, idx) => {
        const display = resolveEmotionDisplay(em.emotionId);
        const before = normalizeIntensityTo10(em.intensity);
        const after =
          showAfter && typeof em.intensityAfter === 'number'
            ? normalizeIntensityTo10(em.intensityAfter)
            : undefined;
        return (
          <span
            key={em.id ?? `${em.emotionId}-${idx}`}
            className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1f1c18]"
            style={{ backgroundColor: display.wheelFill }}
          >
            <span>{display.label}</span>
            <span className="tabular-nums opacity-80">
              {after !== undefined ? `${before} → ${after}` : `${before}`}
            </span>
          </span>
        );
      })}
      {overflow > 0 && (
        <span className="text-[11px] text-[var(--text-secondary)]">
          +{overflow}
        </span>
      )}
    </div>
  );
}

/** Pick the latest weigh-in for a calendar day, falling back to Garmin weight. */
export function getLatestWeightForDay(
  weights: WeightEntry[],
  dateKey: string,
  garminDay?: GarminDayRecord,
): number | undefined {
  const matches = weights.filter((w) => w.dateKey === dateKey);
  if (matches.length > 0) {
    matches.sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''));
    return matches[0].kg;
  }
  return garminDay?.weight_kg;
}
