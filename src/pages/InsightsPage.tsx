import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownRight,
  BookHeart,
  Moon,
  RefreshCw,
  Save,
  Scale,
  Sun,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HealthCharts,
  type HealthKpiMetric,
  type HealthTimeframe,
} from '../components/charts/HealthCharts';
import { DistortionIcon } from '../components/ui/DistortionIcon';
import { db, useAppSettings, useHealthCache } from '../db/db';
import {
  isGitHubSyncConfigured,
  mergeWeightEntries,
  parseHealthManagerProCsv,
  pullAllHealthData,
  pushStoryMarkdown,
  pushWeights,
} from '../db/githubSync';
import type { DiaryEntry, QuickMoodEntry, ThoughtRecord, WeightEntry } from '../db/schema';
import { toDateKey } from '../domain/dates';
import {
  computeHabitHeatmap,
  computeHabitStrength,
  getHabitPeriod,
} from '../domain/habits';
import {
  computeDistortionPatterns,
  computeReappraisalComparison,
  computeTagPatterns,
  computeTopEmotions,
  computeWeeklyCounts,
  filterByTimeRange,
  type PatternTimeRange,
} from '../domain/patterns';

export type InsightsSubTab = 'health' | 'patterns' | 'story';

interface InsightsPageProps {
  initialSubTab?: InsightsSubTab;
  onOpenSettings: () => void;
  onOpenAddMemory: () => void;
}

const TIMEFRAMES: Array<{ id: HealthTimeframe; label: string }> = [
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: '1y', label: '1 ár' },
  { id: '6y', label: '6 ár' },
];

const PATTERN_RANGES: Array<{ id: PatternTimeRange; label: string }> = [
  { id: '7d', label: '7 dagar' },
  { id: '30d', label: '30 dagar' },
  { id: 'all', label: 'Allt' },
];

export function InsightsPage({
  initialSubTab = 'health',
  onOpenSettings,
  onOpenAddMemory,
}: InsightsPageProps) {
  const settings = useAppSettings();
  const cache = useHealthCache();
  const ghConfigured = isGitHubSyncConfigured(settings);
  const gentleView = Boolean(settings.gentleView);

  const [subTab, setSubTab] = useState<InsightsSubTab>(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Health state
  const [timeframe, setTimeframe] = useState<HealthTimeframe>('30d');
  const [selectedMetric, setSelectedMetric] = useState<HealthKpiMetric>('sleepHrs');
  const [refreshing, setRefreshing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Weigh-in state (lives strictly inside Innsýn -> Heilsa under Þyngd)
  const [manualDate, setManualDate] = useState(() => toDateKey());
  const [manualKg, setManualKg] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pattern state
  const [patternRange, setPatternRange] = useState<PatternTimeRange>('30d');

  // Story state
  const [editingStory, setEditingStory] = useState(false);
  const [storyDraft, setStoryDraft] = useState('');
  const [savingStory, setSavingStory] = useState(false);

  const diaryEntries = useLiveQuery(
    () => db.diaryEntries.toArray(),
    [],
    [] as DiaryEntry[],
  );
  const allRecords = useLiveQuery(
    () => db.thoughtRecords.toArray(),
    [],
    [] as ThoughtRecord[],
  );
  const allMoods = useLiveQuery(
    () => db.quickMoods.toArray(),
    [],
    [] as QuickMoodEntry[],
  );

  useEffect(() => {
    if (!editingStory) {
      setStoryDraft(cache.storyMarkdown ?? '');
    }
  }, [cache.storyMarkdown, editingStory]);

  const handleRefresh = async () => {
    if (!ghConfigured) {
      onOpenSettings();
      return;
    }
    setRefreshing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await pullAllHealthData(db);
      setStatusMsg('Heilsugögn uppfærð frá GitHub.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gat ekki sótt heilsugögn.',
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveManualWeight = async () => {
    const parsed = Number(manualKg.replace(',', '.').trim());
    if (!Number.isFinite(parsed) || parsed <= 20 || parsed >= 300) {
      setErrorMsg('Sláðu inn gilda þyngd í kg (t.d. 84,1).');
      return;
    }
    setSavingWeight(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const entry: WeightEntry = {
      id: `manual-${manualDate}`,
      dateKey: manualDate,
      kg: Math.round(parsed * 10) / 10,
      source: 'manual',
    };
    try {
      if (ghConfigured) {
        await pushWeights([entry], db);
        setStatusMsg(`Vigtun (${entry.kg} kg) vistuð og send á GitHub.`);
      } else {
        const merged = mergeWeightEntries(cache.weights, [entry]);
        await db.healthCache.put({
          ...cache,
          id: 'main',
          updatedAt: new Date().toISOString(),
          weights: merged,
        });
        setStatusMsg(`Vigtun (${entry.kg} kg) vistuð staðbundið.`);
      }
      setManualKg('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Villa við að vista vigtun.',
      );
    } finally {
      setSavingWeight(false);
    }
  };

  const handleCsvUpload = async (file: File) => {
    setSavingWeight(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsedEntries = parseHealthManagerProCsv(text);
      if (parsedEntries.length === 0) {
        setErrorMsg(
          'Engar gildar vigtanir fundust í CSV-skránni (væntanlegt Beurer HealthManager Pro snið).',
        );
        return;
      }
      if (ghConfigured) {
        await pushWeights(parsedEntries, db);
        setStatusMsg(
          `${parsedEntries.length} vigtanir lesnar úr CSV og samstilltar á GitHub.`,
        );
      } else {
        const merged = mergeWeightEntries(cache.weights, parsedEntries);
        await db.healthCache.put({
          ...cache,
          id: 'main',
          updatedAt: new Date().toISOString(),
          weights: merged,
        });
        setStatusMsg(`${parsedEntries.length} vigtanir vistaðar staðbundið.`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Villa við lestur á CSV-skrá.',
      );
    } finally {
      setSavingWeight(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveStory = async () => {
    setSavingStory(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (ghConfigured) {
        await pushStoryMarkdown(storyDraft, cache.storySha, db);
        setStatusMsg('Saga mín vistuð á GitHub.');
      } else {
        await db.healthCache.put({
          ...cache,
          id: 'main',
          updatedAt: new Date().toISOString(),
          storyMarkdown: storyDraft,
        });
        setStatusMsg('Saga mín vistuð staðbundið.');
      }
      setEditingStory(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Villa við að vista Sögu mína.',
      );
    } finally {
      setSavingStory(false);
    }
  };

  // Pattern computations
  const filteredRecords = useMemo(
    () => filterByTimeRange(allRecords, patternRange),
    [allRecords, patternRange],
  );
  const filteredMoods = useMemo(
    () => filterByTimeRange(allMoods, patternRange),
    [allMoods, patternRange],
  );
  const weeklyCounts = useMemo(
    () => computeWeeklyCounts(allRecords, allMoods),
    [allRecords, allMoods],
  );
  const maxWeeklyTotal = Math.max(1, ...weeklyCounts.map((w) => w.total));
  const topEmotions = useMemo(
    () => computeTopEmotions(filteredRecords, filteredMoods, 8),
    [filteredRecords, filteredMoods],
  );
  const maxEmotionCount = Math.max(1, ...topEmotions.map((e) => e.count));
  const tagPatterns = useMemo(
    () => computeTagPatterns(filteredRecords),
    [filteredRecords],
  );
  const distortionPatterns = useMemo(
    () => computeDistortionPatterns(filteredRecords),
    [filteredRecords],
  );
  const reappraisal = useMemo(
    () => computeReappraisalComparison(filteredRecords),
    [filteredRecords],
  );

  // Habit heatmap & Loop strengths
  const activeHabits = useMemo(
    () => settings.eveningHabits.filter((h) => h.active),
    [settings.eveningHabits],
  );
  const todayKey = toDateKey();
  const habitHeatmap = useMemo(
    () => computeHabitHeatmap(activeHabits, diaryEntries, cache.garmin, todayKey, 35),
    [activeHabits, diaryEntries, cache.garmin, todayKey],
  );
  const habitStrengths = useMemo(
    () =>
      activeHabits.map((h) => ({
        habit: h,
        strength: computeHabitStrength(h, diaryEntries, cache.garmin, todayKey),
      })),
    [activeHabits, diaryEntries, cache.garmin, todayKey],
  );

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-5">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-editorial text-[28px] font-normal leading-tight text-[var(--text-primary)]">
            Innsýn
          </h1>
          {subTab === 'health' && (
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] hover:opacity-85 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {ghConfigured ? 'Sækja' : 'Tengja'}
            </button>
          )}
          {subTab === 'story' && !editingStory && (
            <button
              type="button"
              onClick={onOpenAddMemory}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] hover:opacity-85"
            >
              <BookHeart className="h-3.5 w-3.5" />
              + Minning
            </button>
          )}
        </div>

        {/* 3-way Sub-tab Pill */}
        <div
          role="tablist"
          aria-label="Innsýnarflokkar"
          className="grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1"
        >
          {(
            [
              { id: 'health', label: 'Heilsa' },
              { id: 'patterns', label: 'Mynstur' },
              { id: 'story', label: 'Saga mín' },
            ] as const
          ).map((item) => {
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSubTab(item.id);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                className={`rounded-full py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {statusMsg && (
        <div className="rounded-2xl bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger)]">
          {errorMsg}
        </div>
      )}

      {/* SUB-TAB 1: HEILSA */}
      {subTab === 'health' && (
        <div className="space-y-4">
          {!ghConfigured && (
            <div
              className="rounded-2xl border px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--warning-bg)',
                borderColor: 'var(--warning-border)',
                color: 'var(--warning-text)',
              }}
            >
              GitHub-samstilling er ekki stillt enn.{' '}
              <button
                type="button"
                onClick={onOpenSettings}
                className="font-bold underline"
              >
                Opna stillingar
              </button>{' '}
              til að tengja einka-repo (`heilsugogn`).
            </div>
          )}

          {/* Timeframe pills */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  timeframe === tf.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <HealthCharts
            timeframe={timeframe}
            garmin={cache.garmin}
            weights={cache.weights}
            diaryEntries={diaryEntries}
            milestones={cache.config?.milestones}
            gentleView={gentleView}
            selectedMetric={selectedMetric}
            onSelectMetric={setSelectedMetric}
          />

          {/* Weight entry & Beurer CSV strictly under Þyngd in Heilsa */}
          {selectedMetric === 'weightKg' && (
            <section className="hampa-card space-y-3 rounded-[24px] p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Skrá þyngd og Beurer CSV
                  </h2>
                </div>
                <span className="text-xs text-[var(--text-secondary)]">
                  {cache.weights.length} vigtanir
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_auto]">
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  aria-label="Dagsetning vigtunar"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualKg}
                  onChange={(e) => setManualKg(e.target.value)}
                  placeholder="kg"
                  className="rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                  aria-label="Þyngd í kílóum"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveManualWeight()}
                  disabled={savingWeight || !manualKg.trim()}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" /> Vista
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  Innflutningur frá Beurer (`HealthManagerPro_Export.csv`):
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleCsvUpload(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={savingWeight}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-page)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Velja CSV
                </button>
              </div>
            </section>
          )}

          {selectedMetric !== 'weightKg' && (
            <button
              type="button"
              onClick={() => setSelectedMetric('weightKg')}
              className="w-full py-2 text-center text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Viltu skrá þyngd eða hlaða inn CSV? Veldu Þyngd hér að ofan ›
            </button>
          )}
        </div>
      )}

      {/* SUB-TAB 2: MYNSTUR */}
      {subTab === 'patterns' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1">
            {PATTERN_RANGES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPatternRange(opt.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  patternRange === opt.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Reappraisal Impact Hero */}
          {reappraisal.emotionCount > 0 && (
            <section className="hampa-card space-y-3 rounded-[24px] p-5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
                <ArrowDownRight className="h-4 w-4" />
                <span>Árangur endurmats</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-editorial text-3xl text-[var(--text-primary)]">
                  {reappraisal.emotionDelta !== null && reappraisal.emotionDelta > 0 ? '+' : ''}
                  {reappraisal.emotionDelta?.toFixed(1).replace('.', ',')} stig
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  meðalbreyting á tilfinningastyrk
                </span>
              </div>
              {reappraisal.avgEmotionBefore !== null &&
                reappraisal.avgEmotionAfter !== null && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>
                        Fyrir ({reappraisal.avgEmotionBefore.toFixed(1).replace('.', ',')}/10)
                      </span>
                      <span>
                        Eftir ({reappraisal.avgEmotionAfter.toFixed(1).replace('.', ',')}/10)
                      </span>
                    </div>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)]"
                        style={{ width: `${Math.min(100, reappraisal.avgEmotionAfter * 10)}%` }}
                      />
                      {reappraisal.avgEmotionBefore > reappraisal.avgEmotionAfter && (
                        <div
                          className="h-full bg-[var(--accent)]/30"
                          style={{
                            width: `${Math.min(100, (reappraisal.avgEmotionBefore - reappraisal.avgEmotionAfter) * 10)}%`,
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}
            </section>
          )}

          {/* Habit Strength & 5-week Heatmap */}
          {activeHabits.length > 0 && (
            <section className="hampa-card space-y-3 rounded-[24px] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Venjustyrkur (síðustu 5 vikur)
                </h2>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Enginn keðjumissir
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5 py-1">
                {habitHeatmap.map((day) => {
                  const opacity =
                    day.ratio === 0
                      ? 0.14
                      : day.ratio < 0.4
                        ? 0.35
                        : day.ratio < 0.85
                          ? 0.65
                          : 1;
                  return (
                    <div
                      key={day.dateKey}
                      title={`${day.dateKey}: ${day.doneCount}/${Math.max(1, day.totalActive - day.skippedCount)}`}
                      className="aspect-square rounded-md"
                      style={{
                        backgroundColor:
                          day.ratio === 0
                            ? 'var(--text-secondary)'
                            : 'var(--accent)',
                        opacity,
                      }}
                    />
                  );
                })}
              </div>
              {!gentleView && (() => {
                const morningStrengths = habitStrengths.filter(
                  ({ habit }) => getHabitPeriod(habit) === 'morning',
                );
                const eveningStrengths = habitStrengths.filter(
                  ({ habit }) => getHabitPeriod(habit) === 'evening',
                );
                const renderGroup = (
                  items: typeof habitStrengths,
                  label: string,
                  isMorning: boolean,
                ) => {
                  if (items.length === 0) return null;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        {isMorning ? (
                          <Sun className="h-3.5 w-3.5 text-[#E59A2E]" />
                        ) : (
                          <Moon className="h-3.5 w-3.5 text-[#8173CE]" />
                        )}
                        <span>{label}</span>
                      </div>
                      {items.map(({ habit, strength }) => (
                        <div key={habit.id} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[var(--text-primary)]">{habit.label}</span>
                            <span className="font-semibold tabular-nums text-[var(--accent)]">
                              {strength}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full rounded-full bg-[var(--accent)] transition-all"
                              style={{ width: `${strength}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                };
                return (
                  <div className="space-y-4 pt-2">
                    {renderGroup(morningStrengths, 'Morgunvenjur', true)}
                    {renderGroup(eveningStrengths, 'Kvöldvenjur', false)}
                  </div>
                );
              })()}
            </section>
          )}

          {/* Weekly Activity Bars */}
          <section className="hampa-card space-y-3 rounded-[24px] p-5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Skráningar á viku (síðustu 8 vikur)
            </h2>
            <div className="grid grid-cols-8 items-end gap-1.5 pt-1">
              {weeklyCounts.map((wk) => {
                const heightPct =
                  wk.total > 0 ? Math.max(12, (wk.total / maxWeeklyTotal) * 100) : 0;
                return (
                  <div key={wk.weekStartKey} className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                      {wk.total > 0 ? wk.total : ''}
                    </span>
                    <div className="flex h-16 w-full items-end justify-center rounded-md bg-[var(--bg-page)] p-0.5">
                      {wk.total > 0 && (
                        <div
                          className="w-full rounded-sm bg-[var(--accent)]"
                          style={{ height: `${heightPct}%` }}
                        />
                      )}
                    </div>
                    <span className="text-[10px] tabular-nums text-[var(--text-secondary)]">
                      {wk.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Top Emotions */}
          {topEmotions.length > 0 && (
            <section className="hampa-card space-y-3 rounded-[24px] p-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Algengustu tilfinningar
              </h2>
              <div className="space-y-2.5">
                {topEmotions.map((em) => (
                  <div key={em.emotionId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: em.ringColor }}
                        />
                        {em.label}
                      </span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {em.count}×
                        {!gentleView && ` · ${em.avgIntensity.toFixed(1).replace('.', ',')}/10`}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(em.count / maxEmotionCount) * 100}%`,
                          backgroundColor: em.ringColor,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tag Patterns (clean divide-y) */}
          {tagPatterns.length > 0 && (
            <section className="hampa-card space-y-2 rounded-[24px] p-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Aðstæður eftir merkjum
              </h2>
              <div className="divide-y">
                {tagPatterns.slice(0, 8).map((tp) => (
                  <div key={tp.tag} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)]">
                        #{tp.tag}
                      </div>
                      {tp.topEmotions.length > 0 && (
                        <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {tp.topEmotions.map((e) => e.label).join(' · ')}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-[var(--text-secondary)]">
                      {tp.count}×
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Cognitive Distortions (clean divide-y) */}
          {distortionPatterns.length > 0 && (
            <section className="hampa-card space-y-2 rounded-[24px] p-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Algengustu hugsanavillur
              </h2>
              <div className="divide-y">
                {distortionPatterns.map((d) => (
                  <div key={d.distortionId} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-[var(--text-primary)]">
                      <DistortionIcon distortionId={d.distortionId} size="sm" />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-[var(--text-secondary)]">
                      {d.count}× · {d.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SUB-TAB 3: SAGA MÍN (Full serene editorial canvas) */}
      {subTab === 'story' && (
        <section className="hampa-card space-y-4 rounded-[24px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              docs/saga-min.md
            </span>
            <div className="flex items-center gap-1.5">
              {editingStory ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStoryDraft(cache.storyMarkdown ?? '');
                      setEditingStory(false);
                    }}
                    className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Hætta við
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveStory()}
                    disabled={savingStory}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingStory ? 'Vista...' : 'Vista'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStoryDraft(cache.storyMarkdown ?? '');
                    setEditingStory(true);
                  }}
                  className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-85"
                >
                  Breyta
                </button>
              )}
            </div>
          </div>

          {editingStory ? (
            <textarea
              value={storyDraft}
              onChange={(e) => setStoryDraft(e.target.value)}
              rows={16}
              placeholder="# Saga mín&#10;&#10;Skrifaðu niður það sem þér finnst skipta máli..."
              className="w-full rounded-2xl border bg-[var(--bg-page)] p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          ) : cache.storyMarkdown?.trim() ? (
            <div className="privacy-text whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
              {cache.storyMarkdown}
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="font-editorial text-lg text-[var(--text-primary)]">
                Sagan þín er enn tóm
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Smelltu á <strong>+ Minning</strong> til að bæta við stuttri
                minningu, eða <strong>Breyta</strong> til að skrifa frjálslega.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
