import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, Check, Moon, Settings2, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScalePicker } from '../ui/ScalePicker';
import {
  ENERGY_SCALES,
  INTEREST_SCALES,
  LEVEL_LABELS,
  MOOD_SCALES,
} from '../../data/defaults';
import {
  clearDeletionTombstone,
  db,
  ensureSettings,
  recordDeletion,
  useAppSettings,
  useHealthCache,
} from '../../db/db';
import { scheduleAutoSync } from '../../db/githubSync';
import type { DiaryEntry, DiaryHabitCheck, EveningHabitDef, LevelRating } from '../../db/schema';
import { toDateKey } from '../../domain/dates';
import { computeHabitStrength, resolveHabitDayStatus } from '../../domain/habits';

interface DiaryEditorCardProps {
  dateKey: string;
  initialSection?: 'morning' | 'evening';
  title?: string;
  onOpenSettings?: () => void;
  compact?: boolean;
}

function isDiaryEntryEmpty(entry: DiaryEntry): boolean {
  const m = entry.morning;
  const hasMorning =
    m !== undefined &&
    (typeof m.sleepHours === 'number' ||
      typeof m.sleepQuality === 'number' ||
      typeof m.energy === 'number' ||
      typeof m.mood === 'number' ||
      (m.gratitude !== undefined && m.gratitude.trim().length > 0));

  const e = entry.evening;
  const hasEvening =
    e !== undefined &&
    (typeof e.mood === 'number' ||
      typeof e.interest === 'number' ||
      e.eveningPhone !== undefined ||
      e.eveningEating !== undefined ||
      (e.foodAndDrink !== undefined && e.foodAndDrink.trim().length > 0) ||
      typeof e.steps === 'number' ||
      e.habits.some((h) => h.answer !== null || h.skipped === true));

  return !hasMorning && !hasEvening;
}

export function DiaryEditorCard({
  dateKey,
  initialSection,
  title = 'Dagbók dagsins',
  onOpenSettings,
  compact = false,
}: DiaryEditorCardProps) {
  const settings = useAppSettings();
  const cache = useHealthCache();
  const allDiaryEntries = useLiveQuery(
    () => db.diaryEntries.toArray(),
    [],
    [] as DiaryEntry[],
  );

  const [section, setSection] = useState<'morning' | 'evening'>(
    () => initialSection ?? (new Date().getHours() < 15 ? 'morning' : 'evening'),
  );
  const [loaded, setLoaded] = useState(false);
  const [entry, setEntry] = useState<DiaryEntry>(() => ({
    dateKey,
    updatedAt: new Date().toISOString(),
  }));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [showExtras, setShowExtras] = useState(false);

  const latestRef = useRef<DiaryEntry>(entry);
  const persistedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection, dateKey]);

  useEffect(() => {
    ensureSettings().catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    db.diaryEntries.get(dateKey).then((existing) => {
      if (!active) return;
      if (existing) {
        setEntry(existing);
        latestRef.current = existing;
        persistedRef.current = true;
      } else {
        const blank: DiaryEntry = {
          dateKey,
          updatedAt: new Date().toISOString(),
        };
        setEntry(blank);
        latestRef.current = blank;
        persistedRef.current = false;
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [dateKey]);

  const writeEntryNow = useCallback(async (candidate: DiaryEntry) => {
    if (isDiaryEntryEmpty(candidate)) {
      if (persistedRef.current) {
        await recordDeletion('diaryEntries', candidate.dateKey, db);
        persistedRef.current = false;
        scheduleAutoSync(db);
      }
      return;
    }
    setSaveState('saving');
    await db.transaction('rw', db.diaryEntries, db.tombstones, async () => {
      await db.diaryEntries.put(candidate);
      await clearDeletionTombstone('diaryEntries', candidate.dateKey, db);
    });
    persistedRef.current = true;
    setSaveState('saved');
    scheduleAutoSync(db);
  }, []);

  const scheduleSave = useCallback(
    (nextEntry: DiaryEntry, immediate = false) => {
      latestRef.current = nextEntry;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (immediate) {
        void writeEntryNow(nextEntry);
        return;
      }
      setSaveState('saving');
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void writeEntryNow(latestRef.current);
      }, 250);
    },
    [writeEntryNow],
  );

  useEffect(() => {
    return () => {
      const hadPending = timerRef.current !== null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (!hadPending) return;
      const latest = latestRef.current;
      if (isDiaryEntryEmpty(latest)) {
        if (persistedRef.current) {
          void recordDeletion('diaryEntries', latest.dateKey, db).then(() =>
            scheduleAutoSync(db),
          );
        }
      } else {
        void db
          .transaction('rw', db.diaryEntries, db.tombstones, async () => {
            await db.diaryEntries.put(latest);
            await clearDeletionTombstone('diaryEntries', latest.dateKey, db);
          })
          .then(() => scheduleAutoSync(db));
      }
    };
  }, []);

  const updateEntry = useCallback(
    (updater: (prev: DiaryEntry) => DiaryEntry, immediate = false) => {
      setEntry((prev) => {
        const next: DiaryEntry = {
          ...updater(prev),
          dateKey,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(next, immediate);
        return next;
      });
    },
    [dateKey, scheduleSave],
  );

  const garminDay = cache.garmin[dateKey];
  const todayKey = toDateKey();
  const gentleView = Boolean(settings.gentleView);

  const habitRows = useMemo(() => {
    const activeDefs: EveningHabitDef[] = settings.eveningHabits.filter((h) => h.active);
    const seen = new Set<string>();
    const rows: Array<{
      def: EveningHabitDef;
      status: 'done' | 'skipped' | 'none';
      autoLabel?: string;
      isAuto: boolean;
      strength: number;
    }> = [];

    for (const def of activeDefs) {
      seen.add(def.id);
      const resolved = resolveHabitDayStatus(def, entry, garminDay);
      const strength = computeHabitStrength(
        def,
        allDiaryEntries,
        cache.garmin,
        todayKey,
      );
      rows.push({
        def,
        status: resolved.status,
        autoLabel: resolved.autoLabel,
        isAuto: resolved.isAuto,
        strength,
      });
    }

    // Include historical habits logged on this day even if currently inactive
    for (const saved of entry.evening?.habits ?? []) {
      if (!seen.has(saved.habitId) && (saved.answer !== null || saved.skipped)) {
        const syntheticDef: EveningHabitDef = {
          id: saved.habitId,
          label: saved.label,
          active: false,
        };
        const resolved = resolveHabitDayStatus(syntheticDef, entry, garminDay);
        rows.push({
          def: syntheticDef,
          status: resolved.status,
          isAuto: false,
          strength: computeHabitStrength(
            syntheticDef,
            allDiaryEntries,
            cache.garmin,
            todayKey,
          ),
        });
      }
    }

    return rows;
  }, [settings.eveningHabits, entry, garminDay, allDiaryEntries, cache.garmin, todayKey]);

  const cycleHabit = (row: (typeof habitRows)[number]) => {
    const nextState: 'done' | 'skipped' | 'none' =
      row.status === 'none'
        ? 'done'
        : row.status === 'done'
          ? 'skipped'
          : 'none';

    updateEntry((prev) => {
      const prevHabits = prev.evening?.habits ?? [];
      const nextCheck: DiaryHabitCheck =
        nextState === 'done'
          ? { habitId: row.def.id, label: row.def.label, answer: true, skipped: false }
          : nextState === 'skipped'
            ? { habitId: row.def.id, label: row.def.label, answer: null, skipped: true }
            : {
                habitId: row.def.id,
                label: row.def.label,
                // Explicit false overrides autoRule so the user can manually uncheck an auto-filled habit
                answer: row.def.autoRule ? false : null,
                skipped: false,
              };

      const exists = prevHabits.some((h) => h.habitId === row.def.id);
      const updatedHabits = exists
        ? prevHabits.map((h) => (h.habitId === row.def.id ? nextCheck : h))
        : [...prevHabits, nextCheck];

      return {
        ...prev,
        evening: {
          ...prev.evening,
          habits: updatedHabits,
        },
      };
    }, true);
  };

  if (!loaded) {
    return (
      <div className="hampa-card rounded-[24px] p-5 text-xs text-[var(--text-secondary)]">
        Hleð dagbók...
      </div>
    );
  }

  const morning = entry.morning ?? {};
  const evening = entry.evening ?? { habits: [] };
  const doneCount = habitRows.filter((r) => r.status === 'done').length;

  const hasExtras =
    evening.eveningPhone !== undefined ||
    evening.eveningEating !== undefined ||
    Boolean(evening.foodAndDrink?.trim());

  return (
    <section className="hampa-card space-y-4 rounded-[24px] p-5">
      {/* Header + Segmented Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {habitRows.length > 0 && section === 'evening'
              ? `${doneCount} af ${habitRows.length} venjum`
              : saveState === 'saving'
                ? 'Vista...'
                : saveState === 'saved'
                  ? 'Vistað sjálfkrafa'
                  : section === 'morning'
                    ? 'Stutt morguntékk'
                    : 'Kvölduppgjör'}
            {habitRows.length > 0 &&
              section === 'evening' &&
              saveState === 'saved' &&
              ' · Vistað'}
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            onClick={() => setSection('morning')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
              section === 'morning'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sun className="h-3.5 w-3.5 text-[#E59A2E]" />
            Morgunn
          </button>
          <button
            type="button"
            onClick={() => setSection('evening')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
              section === 'evening'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Moon className="h-3.5 w-3.5 text-[#8173CE]" />
            Kvöld
          </button>
        </div>
      </div>

      {section === 'morning' ? (
        <div className="space-y-4 pt-1">
          <ScalePicker
            label="Orka að morgni"
            value={morning.energy}
            labels={ENERGY_SCALES}
            onChange={(val) =>
              updateEntry(
                (prev) => ({
                  ...prev,
                  morning: { ...prev.morning, energy: val },
                }),
                true,
              )
            }
          />

          <ScalePicker
            label="Líðan að morgni"
            value={morning.mood}
            labels={MOOD_SCALES}
            onChange={(val) =>
              updateEntry(
                (prev) => ({
                  ...prev,
                  morning: { ...prev.morning, mood: val },
                }),
                true,
              )
            }
          />

          <div className="space-y-1.5">
            <label
              htmlFor={`diary-gratitude-${dateKey}`}
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Þakklæti
            </label>
            <textarea
              id={`diary-gratitude-${dateKey}`}
              rows={2}
              value={morning.gratitude ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                updateEntry((prev) => ({
                  ...prev,
                  morning: { ...prev.morning, gratitude: val },
                }));
              }}
              placeholder="Eitt lítið eða stórt sem þú ert þakklát(ur) fyrir..."
              className="privacy-text w-full rounded-2xl border bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4 pt-1">
          <ScalePicker
            label="Líðan að kvöldi"
            value={evening.mood}
            labels={MOOD_SCALES}
            onChange={(val) =>
              updateEntry(
                (prev) => ({
                  ...prev,
                  evening: {
                    habits: prev.evening?.habits ?? [],
                    ...prev.evening,
                    mood: val,
                  },
                }),
                true,
              )
            }
          />

          <ScalePicker
            label="Áhugi og gleði"
            value={evening.interest}
            labels={INTEREST_SCALES}
            onChange={(val) =>
              updateEntry(
                (prev) => ({
                  ...prev,
                  evening: {
                    habits: prev.evening?.habits ?? [],
                    ...prev.evening,
                    interest: val,
                  },
                }),
                true,
              )
            }
          />

          {/* 1-tap Habits (done -> skipped -> none) */}
          <div className="border-t pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Venjur dagsins
              </span>
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Breyta</span>
                </button>
              ) : (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  1 smellur · engar keðjur
                </span>
              )}
            </div>

            {habitRows.length === 0 ? (
              <p className="rounded-2xl bg-[var(--bg-page)] p-3 text-xs text-[var(--text-secondary)]">
                Engar venjur skráðar. Bættu við venjum í Stillingum.
              </p>
            ) : (
              <div className="divide-y">
                {habitRows.map((row) => {
                  const isDone = row.status === 'done';
                  const isSkipped = row.status === 'skipped';
                  return (
                    <button
                      key={row.def.id}
                      type="button"
                      onClick={() => cycleHabit(row)}
                      aria-label={`${row.def.label}: ${isDone ? 'lokið' : isSkipped ? 'sleppt' : 'óskráð'}`}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-opacity hover:opacity-85"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isDone
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                              : isSkipped
                                ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                                : 'border-[var(--border-strong)] bg-transparent'
                          }`}
                        >
                          {isDone && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                          {isSkipped && <Ban className="h-3 w-3" />}
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`truncate text-sm font-medium ${
                              isSkipped
                                ? 'text-[var(--text-secondary)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {row.def.label}
                          </div>
                          {row.isAuto && row.autoLabel && (
                            <div className="text-[11px] font-medium text-[var(--accent)]">
                              {gentleView ? 'Sjálfvirkt úr Garmin' : row.autoLabel}
                            </div>
                          )}
                          {isSkipped && (
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              Sleppt í dag · styrkur helst óbreyttur
                            </div>
                          )}
                        </div>
                      </div>
                      {!gentleView && row.strength > 0 && (
                        <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                          {row.strength}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collapsible secondary evening fields to reduce clutter on Í dag */}
          {compact && !showExtras && !hasExtras ? (
            <button
              type="button"
              onClick={() => setShowExtras(true)}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              + Sími, kvöldát og matur/drykkur
            </button>
          ) : (
            <div className="space-y-3 border-t pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      key: 'eveningPhone',
                      label: 'Kvöldsímanotkun',
                      value: evening.eveningPhone,
                    },
                    {
                      key: 'eveningEating',
                      label: 'Kvöldát',
                      value: evening.eveningEating,
                    },
                  ] as const
                ).map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--text-secondary)]">
                      {field.label}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['litid', 'midlungs', 'mikid'] as LevelRating[]).map(
                        (level) => {
                          const active = field.value === level;
                          return (
                            <button
                              key={level}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                updateEntry(
                                  (prev) => ({
                                    ...prev,
                                    evening: {
                                      habits: prev.evening?.habits ?? [],
                                      ...prev.evening,
                                      [field.key]: active ? undefined : level,
                                    },
                                  }),
                                  true,
                                )
                              }
                              className={`min-h-[38px] rounded-xl px-2 text-xs font-semibold transition-colors ${
                                active
                                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                                  : 'bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {LEVEL_LABELS[level]}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={`diary-food-${dateKey}`}
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Matur og drykkur
                </label>
                <textarea
                  id={`diary-food-${dateKey}`}
                  rows={2}
                  value={evening.foodAndDrink ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateEntry((prev) => ({
                      ...prev,
                      evening: {
                        habits: prev.evening?.habits ?? [],
                        ...prev.evening,
                        foodAndDrink: val,
                      },
                    }));
                  }}
                  placeholder="Stutt yfirlit yfir máltíðir, vatn, koffín..."
                  className="privacy-text w-full rounded-2xl border bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
