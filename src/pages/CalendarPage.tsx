import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Smile,
  Zap,
} from 'lucide-react';
import { useMemo } from 'react';
import { DayEmotionRing } from '../components/ui/DayEmotionRing';
import {
  EmotionPills,
  getLatestWeightForDay,
  ThoughtStatusBadge,
} from '../components/ui/EntryBadges';
import {
  ENERGY_SCALES,
  INTEREST_SCALES,
  LEVEL_LABELS,
  MOOD_SCALES,
} from '../data/defaults';
import { db, useAppSettings, useHealthCache } from '../db/db';
import type { DiaryEntry, QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { computeDayEmotionBlend } from '../domain/calendar';
import { getThoughtRecordSummary } from '../domain/thoughtRecord';
import {
  ICELANDIC_WEEKDAYS_SHORT,
  formatIcelandicDate,
  formatIcelandicMonthYear,
  formatShortIcelandicDate,
  formatTimeOfDay,
  getMonthGrid,
  getWeekDateKeys,
  parseDateKey,
  shiftDateKey,
  toDateKey,
} from '../domain/dates';

export interface CalendarViewState {
  viewMode: 'week' | 'month';
  selectedDateKey: string;
  anchorDateKey: string;
}

interface CalendarPageProps {
  viewState: CalendarViewState;
  onChangeViewState: (next: CalendarViewState) => void;
  onOpenThoughtRecordDetail: (id: string) => void;
  onOpenQuickMood: (id: string) => void;
  onOpenDiary: (dateKey: string) => void;
  onOpenDayView: (dateKey: string) => void;
}

export function CalendarPage({
  viewState,
  onChangeViewState,
  onOpenThoughtRecordDetail,
  onOpenQuickMood,
  onOpenDiary,
  onOpenDayView,
}: CalendarPageProps) {
  const todayKey = toDateKey();
  const { viewMode, selectedDateKey, anchorDateKey } = viewState;
  const setViewMode = (nextMode: 'week' | 'month') =>
    onChangeViewState({ ...viewState, viewMode: nextMode });
  const setSelectedDateKey = (nextDateKey: string) =>
    onChangeViewState({ ...viewState, selectedDateKey: nextDateKey });
  const setAnchorDateKey = (nextAnchorDateKey: string) =>
    onChangeViewState({ ...viewState, anchorDateKey: nextAnchorDateKey });

  const thoughtRecords = useLiveQuery(
    () => db.thoughtRecords.toArray(),
    [],
    [] as ThoughtRecord[],
  );
  const quickMoods = useLiveQuery(
    () => db.quickMoods.toArray(),
    [],
    [] as QuickMoodEntry[],
  );
  const diaryEntries = useLiveQuery(
    () => db.diaryEntries.toArray(),
    [],
    [] as DiaryEntry[],
  );
  const cache = useHealthCache();
  const settings = useAppSettings();
  const gentleView = Boolean(settings.gentleView);

  const diaryByDate = useMemo(
    () => new Map(diaryEntries.map((d) => [d.dateKey, d])),
    [diaryEntries],
  );

  const anchorDate = parseDateKey(anchorDateKey);
  const anchorYear = anchorDate.getFullYear();
  const anchorMonth = anchorDate.getMonth();

  const weekKeys = useMemo(
    () => getWeekDateKeys(anchorDateKey),
    [anchorDateKey],
  );
  const monthCells = useMemo(
    () => getMonthGrid(anchorYear, anchorMonth),
    [anchorYear, anchorMonth],
  );

  const navigatePeriod = (dir: -1 | 1) => {
    if (viewMode === 'week') {
      setAnchorDateKey(shiftDateKey(anchorDateKey, dir * 7));
      return;
    }
    const nextMonthDate = new Date(anchorYear, anchorMonth + dir, 1, 12, 0, 0, 0);
    setAnchorDateKey(toDateKey(nextMonthDate));
  };

  const jumpToday = () => {
    onChangeViewState({
      ...viewState,
      anchorDateKey: todayKey,
      selectedDateKey: todayKey,
    });
  };

  const periodTitle =
    viewMode === 'month'
      ? formatIcelandicMonthYear(anchorYear, anchorMonth)
      : `${formatShortIcelandicDate(weekKeys[0])} – ${formatShortIcelandicDate(weekKeys[6])}`;

  const selectedDayBlend = useMemo(
    () => computeDayEmotionBlend(thoughtRecords, quickMoods, selectedDateKey),
    [thoughtRecords, quickMoods, selectedDateKey],
  );

  const selectedDayThoughts = useMemo(
    () =>
      thoughtRecords
        .filter((r) => r.dateKey === selectedDateKey)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [thoughtRecords, selectedDateKey],
  );

  const selectedDayMoods = useMemo(
    () =>
      quickMoods
        .filter((m) => m.dateKey === selectedDateKey)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [quickMoods, selectedDateKey],
  );

  const selectedDiary = diaryByDate.get(selectedDateKey);
  const garminDay = cache.garmin[selectedDateKey];
  const dayWeight = getLatestWeightForDay(cache.weights, selectedDateKey, garminDay);

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            {periodTitle}
          </p>
          <h1 className="font-editorial text-[28px] font-normal leading-tight text-[var(--text-primary)]">
            Dagatal
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {selectedDateKey !== todayKey && (
            <button
              type="button"
              onClick={jumpToday}
              className="rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
            >
              Í dag
            </button>
          )}
          <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                viewMode === 'week'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Vika
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                viewMode === 'month'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Mánuður
            </button>
          </div>
        </div>
      </header>

      {/* Calendar Card */}
      <section className="hampa-card space-y-3 rounded-[24px] p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigatePeriod(-1)}
            aria-label={viewMode === 'week' ? 'Fyrri vika' : 'Fyrri mánuður'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-[var(--text-primary)]">
            {periodTitle}
          </span>
          <button
            type="button"
            onClick={() => navigatePeriod(1)}
            aria-label={viewMode === 'week' ? 'Næsta vika' : 'Næsti mánuður'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-[var(--text-secondary)]">
          {ICELANDIC_WEEKDAYS_SHORT.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        {viewMode === 'week' ? (
          <div className="grid grid-cols-7 gap-1">
            {weekKeys.map((dk) => {
              const d = parseDateKey(dk);
              const segments = computeDayEmotionBlend(
                thoughtRecords,
                quickMoods,
                dk,
              );
              const hasDiary = diaryByDate.has(dk);
              const isSelected = dk === selectedDateKey;
              return (
                <button
                  key={dk}
                  type="button"
                  onClick={() => setSelectedDateKey(dk)}
                  aria-label={formatIcelandicDate(dk)}
                  aria-pressed={isSelected}
                  className="flex flex-col items-center gap-1 rounded-xl py-1.5 hover:bg-[var(--bg-subtle)]/50"
                >
                  <DayEmotionRing
                    segments={segments}
                    dayNumber={d.getDate()}
                    size={44}
                    selected={isSelected}
                    isToday={dk === todayKey}
                  />
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      hasDiary ? 'bg-[var(--accent)]' : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-y-1">
            {monthCells.map((cell) => {
              const segments = computeDayEmotionBlend(
                thoughtRecords,
                quickMoods,
                cell.dateKey,
              );
              const hasDiary = diaryByDate.has(cell.dateKey);
              const isSelected = cell.dateKey === selectedDateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(cell.dateKey)}
                  aria-label={formatIcelandicDate(cell.dateKey)}
                  aria-pressed={isSelected}
                  className="flex flex-col items-center gap-0.5 rounded-xl py-1 hover:bg-[var(--bg-subtle)]/50"
                >
                  <DayEmotionRing
                    segments={segments}
                    dayNumber={cell.dayNumber}
                    size={40}
                    selected={isSelected}
                    isToday={cell.dateKey === todayKey}
                    muted={!cell.inCurrentMonth}
                  />
                  <span
                    className={`h-1 w-1 rounded-full ${
                      hasDiary ? 'bg-[var(--accent)]' : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* SELECTED DAY VIEW */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            {formatIcelandicDate(selectedDateKey)}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenDayView(selectedDateKey)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <CalendarIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Dagsyfirlit</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenDiary(selectedDateKey)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-subtle)]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Dagbók</span>
            </button>
          </div>
        </div>

        {/* Garmin summary card if available */}
        {(garminDay || dayWeight !== undefined) && !gentleView && (
          <div className="hampa-card space-y-2 rounded-[22px] p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Garmin & þyngd</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-primary)]">
              {typeof garminDay?.sleep_hrs === 'number' && (
                <span>
                  Svefn: <strong>{garminDay.sleep_hrs.toFixed(1)} klst.</strong>
                  {typeof garminDay.sleep_score === 'number'
                    ? ` (${garminDay.sleep_score})`
                    : ''}
                </span>
              )}
              {typeof garminDay?.hrv_ms === 'number' && (
                <span>
                  HRV: <strong>{garminDay.hrv_ms} ms</strong>
                </span>
              )}
              {(typeof garminDay?.bb_high === 'number' ||
                typeof garminDay?.bb_low === 'number') && (
                <span>
                  BB:{' '}
                  <strong>
                    {garminDay?.bb_high ?? '–'}→{garminDay?.bb_low ?? '–'}
                  </strong>
                </span>
              )}
              {typeof garminDay?.steps === 'number' && (
                <span>
                  Skref:{' '}
                  <strong>{garminDay.steps.toLocaleString('is-IS')}</strong>
                </span>
              )}
              {typeof dayWeight === 'number' && (
                <span>
                  Þyngd: <strong>{dayWeight.toFixed(1)} kg</strong>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Energy & Mood Side-by-Side */}
        <div className="grid grid-cols-2 gap-3">
          <div className="hampa-card space-y-2 rounded-[22px] p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
              <Zap className="h-3.5 w-3.5 text-[#E59A2E]" />
              <span>Orka og áhugi</span>
            </div>
            {selectedDiary &&
            (typeof selectedDiary.morning?.energy === 'number' ||
              typeof selectedDiary.evening?.interest === 'number' ||
              selectedDiary.evening?.eveningPhone ||
              selectedDiary.evening?.eveningEating) ? (
              <div className="space-y-1">
                {typeof selectedDiary.morning?.energy === 'number' && (
                  <p className="text-xs text-[var(--text-primary)]">
                    <strong>Orka:</strong> {selectedDiary.morning.energy}/5 ·{' '}
                    {ENERGY_SCALES[selectedDiary.morning.energy]}
                  </p>
                )}
                {typeof selectedDiary.evening?.interest === 'number' && (
                  <p className="text-xs text-[var(--text-primary)]">
                    <strong>Áhugi:</strong> {selectedDiary.evening.interest}/5 ·{' '}
                    {INTEREST_SCALES[selectedDiary.evening.interest]}
                  </p>
                )}
                {selectedDiary.evening?.eveningPhone && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Sími: {LEVEL_LABELS[selectedDiary.evening.eveningPhone]}
                  </p>
                )}
                {selectedDiary.evening?.eveningEating && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Kvöldát: {LEVEL_LABELS[selectedDiary.evening.eveningEating]}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                Engin skráning
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border bg-[var(--bg-surface)] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
              <Smile className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Líðan</span>
            </div>

            {selectedDayBlend.length === 0 &&
            typeof selectedDiary?.morning?.mood !== 'number' &&
            typeof selectedDiary?.evening?.mood !== 'number' ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Engin líðan skráð
              </p>
            ) : (
              <div className="space-y-1.5">
                {typeof selectedDiary?.morning?.mood === 'number' && (
                  <p className="text-xs text-[var(--text-primary)]">
                    Morgunn: <strong>{selectedDiary.morning.mood}/5</strong> (
                    {MOOD_SCALES[selectedDiary.morning.mood]})
                  </p>
                )}
                {typeof selectedDiary?.evening?.mood === 'number' && (
                  <p className="text-xs text-[var(--text-primary)]">
                    Kvöld: <strong>{selectedDiary.evening.mood}/5</strong> (
                    {MOOD_SCALES[selectedDiary.evening.mood]})
                  </p>
                )}
                {selectedDayBlend.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {selectedDayBlend.map((seg) => (
                      <span
                        key={seg.coreId}
                        className="inline-flex items-center gap-1 rounded-full border bg-[var(--bg-page)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: seg.ringColor }}
                        />
                        <span>{seg.label}</span>
                        <span className="tabular-nums text-[var(--text-secondary)]">
                          {Math.round(seg.ratio * 100)}%
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Thought records on selected day */}
        {selectedDayThoughts.length > 0 && (
          <div className="space-y-2">
            <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Hugsanaskráningar ({selectedDayThoughts.length})
            </h3>
            {selectedDayThoughts.map((r) => {
              const { title, thoughtPreview } = getThoughtRecordSummary(r);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenThoughtRecordDetail(r.id)}
                  className="w-full rounded-2xl border bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:border-[var(--accent)]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <span>{formatTimeOfDay(r.createdAt)}</span>
                    <ThoughtStatusBadge record={r} />
                  </div>
                  {title && (
                    <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                      {title}
                    </p>
                  )}
                  {(thoughtPreview || !title) && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {thoughtPreview ?? 'Engin lýsing á aðstæðum'}
                    </p>
                  )}
                  {r.emotions.length > 0 && (
                    <div className="mt-2">
                      <EmotionPills
                        emotions={r.emotions.map((em) => ({
                          id: em.id,
                          emotionId: em.emotionId,
                          intensity: em.intensityBefore,
                        }))}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick moods on selected day */}
        {selectedDayMoods.length > 0 && (
          <div className="space-y-2">
            <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Skrá líðan ({selectedDayMoods.length})
            </h3>
            {selectedDayMoods.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenQuickMood(m.id)}
                className="w-full rounded-2xl border bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:border-[var(--accent)]"
              >
                <div className="text-xs text-[var(--text-secondary)]">
                  {formatTimeOfDay(m.createdAt)}
                </div>
                <div className="mt-1.5">
                  <EmotionPills emotions={m.emotions} />
                </div>
                {m.note.trim() && (
                  <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                    {m.note}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        {selectedDiary && (
          <div className="space-y-2 rounded-2xl border bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Dagbókarfærsla
              </h3>
              <button
                type="button"
                onClick={() => onOpenDiary(selectedDateKey)}
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Breyta
              </button>
            </div>
            {selectedDiary.morning?.gratitude?.trim() && (
              <p className="text-sm text-[var(--text-primary)]">
                <strong className="font-semibold">Þakklæti:</strong>{' '}
                {selectedDiary.morning.gratitude}
              </p>
            )}
            {selectedDiary.evening?.foodAndDrink?.trim() && (
              <p className="text-sm text-[var(--text-primary)]">
                <strong className="font-semibold">Matur og drykkur:</strong>{' '}
                {selectedDiary.evening.foodAndDrink}
              </p>
            )}
            {selectedDiary.morning?.habits?.some((h) => h.answer !== null) && (
              <div className="space-y-1 pt-1">
                <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Morgunvenjur
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDiary.morning.habits
                    .filter((h) => h.answer !== null)
                    .map((h) => (
                      <span
                        key={`morning-${h.habitId}`}
                        className="rounded-lg border bg-[var(--bg-page)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                      >
                        {h.label}: <strong>{h.answer ? 'Já' : 'Nei'}</strong>
                      </span>
                    ))}
                </div>
              </div>
            )}
            {selectedDiary.evening?.habits.some((h) => h.answer !== null) && (
              <div className="space-y-1 pt-1">
                <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Kvöldvenjur
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDiary.evening.habits
                    .filter((h) => h.answer !== null)
                    .map((h) => (
                      <span
                        key={`evening-${h.habitId}`}
                        className="rounded-lg border bg-[var(--bg-page)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                      >
                        {h.label}: <strong>{h.answer ? 'Já' : 'Nei'}</strong>
                      </span>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {selectedDayThoughts.length === 0 &&
          selectedDayMoods.length === 0 &&
          !selectedDiary &&
          !garminDay && (
            <div className="rounded-2xl border border-dashed bg-[var(--bg-surface)]/60 p-6 text-center text-sm text-[var(--text-secondary)]">
              Engar færslur skráðar þennan dag.
            </div>
          )}
      </section>
    </div>
  );
}
