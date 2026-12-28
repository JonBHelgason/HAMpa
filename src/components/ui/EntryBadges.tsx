import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../../data/emotionWheel';
import type { GarminDayRecord, ThoughtRecord, WeightEntry } from '../../db/schema';

export function ThoughtStatusBadge({ record }: { record: ThoughtRecord }) {
  if (record.status === 'draft') {
    return (
      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
        Uppkast
      </span>
    );
  }
  if (record.status === 'incomplete') {
    return (
      <span
        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
        style={{
          backgroundColor: 'var(--warning-bg)',
          color: 'var(--warning-text)',
        }}
      >
        Bíður endurmats
      </span>
    );
  }
  if (record.reappraisalSkipped) {
    return (
      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
        Endurmati sleppt
      </span>
    );
  }
  return (
    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
      Endurmetið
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
  hideIntensity = false,
}: {
  emotions: EmotionPillItem[];
  max?: number;
  showAfter?: boolean;
  hideIntensity?: boolean;
}) {
  if (emotions.length === 0) return null;
  const visible = typeof max === 'number' ? emotions.slice(0, max) : emotions;
  const overflow =
    typeof max === 'number' && emotions.length > max ? emotions.length - max : 0;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: display.ringColor }}
              aria-hidden="true"
            />
            <span>{display.label}</span>
            {!hideIntensity && (
              <span className="tabular-nums text-[var(--text-secondary)]">
                {after !== undefined ? `${before}→${after}` : `${before}`}
              </span>
            )}
          </span>
        );
      })}
      {overflow > 0 && (
        <span className="text-xs text-[var(--text-secondary)]">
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
