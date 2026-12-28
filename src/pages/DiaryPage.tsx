import {
  ChevronLeft,
  ChevronRight,
  Moon,
  Settings2,
  Smile,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScalePicker } from '../components/ui/ScalePicker';
import {
  ENERGY_SCALES,
  INTEREST_SCALES,
  LEVEL_LABELS,
  MOOD_SCALES,
} from '../data/defaults';
import {
  clearDeletionTombstone,
  db,
  ensureSettings,
  recordDeletion,
  useAppSettings,
} from '../db/db';
import { scheduleAutoSync } from '../db/githubSync';
import type { DiaryEntry, DiaryHabitCheck, LevelRating } from '../db/schema';
import {
  formatIcelandicDate,
  shiftDateKey,
  toDateKey,
} from '../domain/dates';

interface DiaryPageProps {
  selectedDateKey: string;
  initialSection?: 'morning' | 'evening';
  onChangeDateKey: (dateKey: string) => void;
  onOpenSettings: () => void;
  onOpenQuickMood?: (dateKey: string) => void;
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
      e.habits.some((h) => h.answer !== null));

  return !hasMorning && !hasEvening;
}

interface DiaryDayEditorProps {
  dateKey: string;
  section: 'morning' | 'evening';
  onChangeSection: (section: 'morning' | 'evening') => void;
  onOpenSettings: () => void;
  onOpenQuickMood?: (dateKey: string) => void;
}

function DiaryDayEditor({
  dateKey,
  section,
  onChangeSection,
  onOpenSettings,
  onOpenQuickMood,
}: DiaryDayEditorProps) {
  const settings = useAppSettings();

  const [loaded, setLoaded] = useState(false);
  const [entry, setEntry] = useState<DiaryEntry>(() => ({
    dateKey,
    updatedAt: new Date().toISOString(),
  }));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(
    'idle',
  );

  const latestRef = useRef<DiaryEntry>(entry);
  const persistedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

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

  const displayHabits = useMemo(() => {
    const existingChecks = entry.evening?.habits ?? [];
    const existingMap = new Map(existingChecks.map((h) => [h.habitId, h]));
    const activeDefs = settings.eveningHabits.filter((h) => h.active);

    const rows: DiaryHabitCheck[] = [];
    const seen = new Set<string>();

    for (const def of activeDefs) {
      const saved = existingMap.get(def.id);
      rows.push({
        habitId: def.id,
        label: def.label,
        answer: saved ? saved.answer : null,
      });
      seen.add(def.id);
    }

    for (const saved of existingChecks) {
      if (!seen.has(saved.habitId) && saved.answer !== null) {
        rows.push(saved);
      }
    }

    return rows;
  }, [settings.eveningHabits, entry.evening?.habits]);

  const setHabitAnswer = (
    habitId: string,
    label: string,
    answer: boolean | null,
  ) => {
    updateEntry((prev) => {
      const prevHabits = prev.evening?.habits ?? [];
      const exists = prevHabits.some((h) => h.habitId === habitId);
      const updatedHabits = exists
        ? prevHabits.map((h) =>
            h.habitId === habitId ? { ...h, label, answer } : h,
          )
        : [...prevHabits, { habitId, label, answer }];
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
      <p className="py-4 text-sm text-[var(--text-secondary)]">
        Hleð dagbók...
      </p>
    );
  }

  const morning = entry.morning ?? {};
  const evening = entry.evening ?? { habits: [] };

  return (
    <div className="space-y-4">
      {/* Segmented Morning | Evening switcher */}
      <div className="flex rounded-2xl border bg-[var(--bg-subtle)] p-1">
        <button
          type="button"
          onClick={() => onChangeSection('morning')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
            section === 'morning'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sun className="h-4 w-4 text-[#E59A2E]" />
          Morgunn
        </button>
        <button
          type="button"
          onClick={() => onChangeSection('evening')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
            section === 'evening'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Moon className="h-4 w-4 text-[#8173CE]" />
          Kvöld
        </button>
      </div>

      <div className="flex items-center justify-between text-xs">
        {onOpenQuickMood ? (
          <button
            type="button"
            onClick={() => onOpenQuickMood(dateKey)}
            className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-surface)] px-3 py-1.5 font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <Smile className="h-3.5 w-3.5" />
            Skrá líðan (tilfinning)
          </button>
        ) : (
          <span />
        )}
        <div>
          {saveState === 'saving' && (
            <span className="text-[var(--text-secondary)]">Vista...</span>
          )}
          {saveState === 'saved' && (
            <span className="text-[var(--accent)]">Vistað sjálfkrafa</span>
          )}
        </div>
      </div>

      {section === 'morning' ? (
        <section className="space-y-4 rounded-2xl border bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-[#E59A2E]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Morgunn
            </h2>
          </div>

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
              htmlFor="diary-gratitude"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Þakklæti
            </label>
            <textarea
              id="diary-gratitude"
              rows={2}
              value={morning.gratitude ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                updateEntry((prev) => ({
                  ...prev,
                  morning: { ...prev.morning, gratitude: val },
                }));
              }}
              placeholder="Eitt lítið eða stórt sem þú ert þakklát(ur) fyrir í dag..."
              className="w-full rounded-xl border bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </section>
      ) : (
        <section className="space-y-4 rounded-2xl border bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-[#8173CE]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Kvöld
            </h2>
          </div>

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
            label="Áhugi og gleði í dag"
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
                <span className="block text-sm font-medium text-[var(--text-primary)]">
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
                          className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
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
              htmlFor="diary-food"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Matur og drykkur
            </label>
            <textarea
              id="diary-food"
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
              className="w-full rounded-xl border bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--text-primary)]">
                Kvöldvenjur (Já / Nei)
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Breyta venjulista</span>
              </button>
            </div>

            {displayHabits.length === 0 ? (
              <p className="rounded-xl border border-dashed p-3 text-xs text-[var(--text-secondary)]">
                Engar venjur skráðar. Þú getur bætt við venjum í Stillingum.
              </p>
            ) : (
              <div className="space-y-2">
                {displayHabits.map((habit) => (
                  <div
                    key={habit.habitId}
                    className="flex items-center justify-between gap-3 rounded-xl border bg-[var(--bg-page)] px-3 py-2"
                  >
                    <span className="text-sm text-[var(--text-primary)]">
                      {habit.label}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setHabitAnswer(
                            habit.habitId,
                            habit.label,
                            habit.answer === true ? null : true,
                          )
                        }
                        aria-pressed={habit.answer === true}
                        className={`min-h-[36px] min-w-[48px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                          habit.answer === true
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Já
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHabitAnswer(
                            habit.habitId,
                            habit.label,
                            habit.answer === false ? null : false,
                          )
                        }
                        aria-pressed={habit.answer === false}
                        className={`min-h-[36px] min-w-[48px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                          habit.answer === false
                            ? 'border-[var(--text-primary)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Nei
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export function DiaryPage({
  selectedDateKey,
  initialSection,
  onChangeDateKey,
  onOpenSettings,
  onOpenQuickMood,
}: DiaryPageProps) {
  const todayKey = toDateKey();
  const isToday = selectedDateKey === todayKey;
  const [section, setSection] = useState<'morning' | 'evening'>(
    () => initialSection ?? (new Date().getHours() < 15 ? 'morning' : 'evening'),
  );

  useEffect(() => {
    if (initialSection) {
      setSection(initialSection);
    }
  }, [initialSection, selectedDateKey]);

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-4 px-4 pt-5">
      <header className="space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-[var(--text-primary)]">
            Dagbók
          </h1>
          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDateKey(todayKey)}
              className="rounded-xl border bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-subtle)]"
            >
              Í dag
            </button>
          )}
        </div>

        <div className="flex items-center justify-between rounded-2xl border bg-[var(--bg-surface)] p-1.5">
          <button
            type="button"
            onClick={() => onChangeDateKey(shiftDateKey(selectedDateKey, -1))}
            aria-label="Fyrri dagur"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {formatIcelandicDate(selectedDateKey)}
          </span>
          <button
            type="button"
            onClick={() => onChangeDateKey(shiftDateKey(selectedDateKey, 1))}
            aria-label="Næsti dagur"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </header>

      <DiaryDayEditor
        key={selectedDateKey}
        dateKey={selectedDateKey}
        section={section}
        onChangeSection={setSection}
        onOpenSettings={onOpenSettings}
        onOpenQuickMood={onOpenQuickMood}
      />
    </div>
  );
}
