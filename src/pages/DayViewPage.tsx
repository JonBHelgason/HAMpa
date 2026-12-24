import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ChevronLeft,
  Plus,
  Sparkles,
  Sun,
  Moon,
} from 'lucide-react';
import { DayEmotionRing } from '../components/ui/DayEmotionRing';
import { LEVEL_LABELS } from '../data/defaults';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../data/emotionWheel';
import { db, useHealthCache } from '../db/db';
import { computeDayEmotionBlend } from '../domain/calendar';
import {
  formatIcelandicDate,
  formatTimeOfDay,
  parseDateKey,
} from '../domain/dates';

interface DayViewPageProps {
  dateKey: string;
  onBack: () => void;
  onOpenDiary: (dateKey: string, section: 'morning' | 'evening') => void;
  onOpenThoughtRecord: (id: string) => void;
  onOpenQuickMood: (id: string) => void;
  onNewThoughtRecord: (dateKey: string) => void;
  onNewQuickMood: (dateKey: string) => void;
}

export function DayViewPage({
  dateKey,
  onBack,
  onOpenDiary,
  onOpenThoughtRecord,
  onOpenQuickMood,
  onNewThoughtRecord,
  onNewQuickMood,
}: DayViewPageProps) {
  const thoughtRecords =
    useLiveQuery(
      () => db.thoughtRecords.where('dateKey').equals(dateKey).toArray(),
      [dateKey],
    ) ?? [];
  const quickMoods =
    useLiveQuery(
      () => db.quickMoods.where('dateKey').equals(dateKey).toArray(),
      [dateKey],
    ) ?? [];
  const diary = useLiveQuery(
    () => db.diaryEntries.get(dateKey),
    [dateKey],
  );
  const cache = useHealthCache();

  const segments = computeDayEmotionBlend(thoughtRecords, quickMoods, dateKey);
  const dayNumber = parseDateKey(dateKey).getDate();
  const garminDay = cache.garmin[dateKey];
  const dayWeight = cache.weights.find((w) => w.dateKey === dateKey)?.kg ?? garminDay?.weight_kg;

  const combined = [
    ...thoughtRecords.map((r) => ({
      kind: 'thought' as const,
      createdAt: r.createdAt,
      record: r,
    })),
    ...quickMoods.map((m) => ({
      kind: 'mood' as const,
      createdAt: m.createdAt,
      entry: m,
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-4">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Til baka"
          className="flex h-10 w-10 items-center justify-center rounded-xl border bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold text-[var(--text-primary)]">
          {formatIcelandicDate(dateKey)}
        </h1>
      </header>

      {/* Large Emotion Ring */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-[var(--bg-surface)] p-5">
        <DayEmotionRing
          segments={segments}
          dayNumber={dayNumber}
          size={92}
        />
        {segments.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-2">
            {segments.map((seg) => (
              <span
                key={seg.coreId}
                className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-page)] px-2.5 py-0.5 text-xs text-[var(--text-primary)]"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: seg.ringColor }}
                />
                {seg.label} ({Math.round(seg.ratio * 100)}%)
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Engar tilfinningar skráðar þennan dag enn.
          </p>
        )}
      </div>

      {/* Garmin metrics card */}
      {(garminDay || dayWeight !== undefined) && (
        <section className="space-y-2.5 rounded-2xl border bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
            <Activity className="h-4 w-4 text-[var(--accent)]" />
            Garmin & þyngd
          </div>
          <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-4">
            {typeof garminDay?.sleep_hrs === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Svefn</div>
                <div className="text-sm font-bold tabular-nums">
                  {garminDay.sleep_hrs.toFixed(1)} klst.
                </div>
              </div>
            )}
            {typeof garminDay?.sleep_score === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Svefnstig</div>
                <div className="text-sm font-bold tabular-nums">{garminDay.sleep_score}</div>
              </div>
            )}
            {(typeof garminDay?.bb_high === 'number' ||
              typeof garminDay?.bb_low === 'number') && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Body Battery</div>
                <div className="text-sm font-bold tabular-nums">
                  {garminDay?.bb_high ?? '–'}→{garminDay?.bb_low ?? '–'}
                </div>
              </div>
            )}
            {typeof garminDay?.hrv_ms === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">HRV</div>
                <div className="text-sm font-bold tabular-nums">{garminDay.hrv_ms} ms</div>
              </div>
            )}
            {typeof garminDay?.resting_hr === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Hvíldarpúls</div>
                <div className="text-sm font-bold tabular-nums">{garminDay.resting_hr}</div>
              </div>
            )}
            {typeof garminDay?.avg_stress === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Streita</div>
                <div className="text-sm font-bold tabular-nums">{garminDay.avg_stress}</div>
              </div>
            )}
            {typeof garminDay?.steps === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Skref</div>
                <div className="text-sm font-bold tabular-nums">
                  {garminDay.steps.toLocaleString('is-IS')}
                </div>
              </div>
            )}
            {typeof dayWeight === 'number' && (
              <div className="rounded-xl bg-[var(--bg-page)] p-2">
                <div className="text-[10px] text-[var(--text-secondary)]">Þyngd</div>
                <div className="text-sm font-bold tabular-nums">{dayWeight.toFixed(1)} kg</div>
              </div>
            )}
          </div>
          {garminDay?.activities && (
            <p className="text-xs text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">Æfingar:</span>{' '}
              {garminDay.activities}
            </p>
          )}
        </section>
      )}

      {/* Diary Summary + Quick Edit */}
      <section className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Dagbók dagsins</h2>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onOpenDiary(dateKey, 'morning')}
              className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Sun className="h-3.5 w-3.5 text-amber-500" /> Morgunn
            </button>
            <button
              type="button"
              onClick={() => onOpenDiary(dateKey, 'evening')}
              className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Moon className="h-3.5 w-3.5 text-indigo-400" /> Kvöld
            </button>
          </div>
        </div>
        {diary?.morning || diary?.evening ? (
          <div className="space-y-2 text-xs text-[var(--text-secondary)]">
            {diary.morning && (
              <p>
                <strong className="text-[var(--text-primary)]">Morgunn:</strong>{' '}
                {diary.morning.energy ? `Orka ${diary.morning.energy}/5` : ''}
                {diary.morning.energy && diary.morning.mood ? ' · ' : ''}
                {diary.morning.mood ? `Líðan ${diary.morning.mood}/5` : ''}
                {diary.morning.gratitude ? ` — ${diary.morning.gratitude}` : ''}
              </p>
            )}
            {diary.evening && (
              <p>
                <strong className="text-[var(--text-primary)]">Kvöld:</strong>{' '}
                {[
                  diary.evening.mood ? `Líðan ${diary.evening.mood}/5` : null,
                  diary.evening.interest ? `Áhugi ${diary.evening.interest}/5` : null,
                  diary.evening.eveningPhone
                    ? `Sími: ${LEVEL_LABELS[diary.evening.eveningPhone]}`
                    : null,
                  diary.evening.eveningEating
                    ? `Kvöldát: ${LEVEL_LABELS[diary.evening.eveningEating]}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Engin dagbókarfærsla fyrir þennan dag enn.
          </p>
        )}
      </section>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNewThoughtRecord(dateKey)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-text)]"
        >
          <Plus className="h-4 w-4" /> Skrá hugsun
        </button>
        <button
          type="button"
          onClick={() => onNewQuickMood(dateKey)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)]"
        >
          <Sparkles className="h-4 w-4 text-[var(--accent)]" /> Skrá líðan
        </button>
      </div>

      {/* Entries list */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          Skráningar dagsins ({combined.length})
        </h2>
        {combined.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-5 text-center text-xs text-[var(--text-secondary)]">
            Engar hugsanaskráningar eða líðanskraningar þennan dag.
          </p>
        ) : (
          combined.map((item) => {
            if (item.kind === 'thought') {
              const r = item.record;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenThoughtRecord(r.id)}
                  className="w-full space-y-2 rounded-2xl border bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Hugsanaskráning · kl. {formatTimeOfDay(r.createdAt)}
                    </span>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold">
                      {r.status === 'completed'
                        ? 'Lokið'
                        : r.status === 'incomplete'
                          ? 'Ókláruð'
                          : 'Drög'}
                    </span>
                  </div>
                  {r.situation.title?.trim() && (
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      {r.situation.title}
                    </div>
                  )}
                  <p className="line-clamp-2 text-xs text-[var(--text-secondary)]">
                    {r.situation.description || 'Án lýsingar'}
                  </p>
                  {r.emotions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {r.emotions.map((em) => {
                        const d = resolveEmotionDisplay(em.emotionId);
                        return (
                          <span
                            key={em.id}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2 py-0.5 text-[11px] font-semibold text-[#1f1c18]"
                            style={{ backgroundColor: d.wheelFill }}
                          >
                            {d.label} {normalizeIntensityTo10(em.intensityBefore)}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </button>
              );
            }

            const m = item.entry;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenQuickMood(m.id)}
                className="w-full space-y-2 rounded-2xl border bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  Líðanskráning · kl. {formatTimeOfDay(m.createdAt)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {m.emotions.map((em) => {
                    const d = resolveEmotionDisplay(em.emotionId);
                    return (
                      <span
                        key={em.id}
                        className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2 py-0.5 text-[11px] font-semibold text-[#1f1c18]"
                        style={{ backgroundColor: d.wheelFill }}
                      >
                        {d.label} {normalizeIntensityTo10(em.intensity)}
                      </span>
                    );
                  })}
                </div>
                {m.note && (
                  <p className="line-clamp-2 text-xs text-[var(--text-secondary)]">
                    {m.note}
                  </p>
                )}
              </button>
            );
          })
        )}
      </section>
    </div>
  );
}
