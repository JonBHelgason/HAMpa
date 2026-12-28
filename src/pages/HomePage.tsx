import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  RefreshCw,
  Settings,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DiaryEditorCard } from '../components/diary/DiaryEditorCard';
import { BottomSheet } from '../components/ui/BottomSheet';
import { DayEmotionRing } from '../components/ui/DayEmotionRing';
import {
  EmotionPills,
  ThoughtStatusBadge,
} from '../components/ui/EntryBadges';
import { db, ensureSettings, useAppSettings, useHealthCache } from '../db/db';
import {
  isGitHubSyncConfigured,
  syncAllWithGitHub,
} from '../db/githubSync';
import type { DiaryEntry, QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { computeDayEmotionBlend } from '../domain/calendar';
import {
  formatIcelandicDate,
  formatShortIcelandicDate,
  formatTimeOfDay,
  getWeekDateKeys,
  parseDateKey,
  toDateKey,
} from '../domain/dates';
import { groupHomeEntries, type HomeEntryItem } from '../domain/thoughtRecord';

interface HomePageProps {
  onOpenThoughtRecordDetail: (id: string) => void;
  onOpenThoughtRecordEdit: (id: string, initialColumn?: 1 | 2 | 3 | 4) => void;
  onOpenQuickMood: (id: string) => void;
  onOpenDayView: (dateKey: string) => void;
  onOpenCalendar: () => void;
  onOpenSettings: () => void;
}

const WEEK_INITIALS = ['M', 'Þ', 'M', 'F', 'F', 'L', 'S'];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'Góðan morgun';
  if (hour >= 11 && hour < 18) return 'Góðan daginn';
  return 'Góða kvöldið';
}

export function HomePage({
  onOpenThoughtRecordDetail,
  onOpenThoughtRecordEdit,
  onOpenQuickMood,
  onOpenDayView,
  onOpenCalendar,
  onOpenSettings,
}: HomePageProps) {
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

  const [showOlder, setShowOlder] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [pendingSheetOpen, setPendingSheetOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const todayKey = toDateKey();
  const weekKeys = useMemo(() => getWeekDateKeys(todayKey), [todayKey]);
  const diarySet = useMemo(
    () => new Set(diaryEntries.map((d) => d.dateKey)),
    [diaryEntries],
  );
  const latestSummary = useMemo(() => {
    if (cache.summaries.length === 0) return undefined;
    return [...cache.summaries].sort((a, b) => {
      const cmp = (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      if (cmp !== 0) return cmp;
      return b.dateKey.localeCompare(a.dateKey);
    })[0];
  }, [cache.summaries]);

  const grouped = groupHomeEntries(thoughtRecords, quickMoods);
  const syncReady = isGitHubSyncConfigured(settings);
  const privacyBlur = Boolean(settings.privacyBlur);
  const gentleView = Boolean(settings.gentleView);

  const handleTogglePrivacy = async () => {
    const current = await ensureSettings(db);
    await db.settings.put({
      ...current,
      privacyBlur: !current.privacyBlur,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleQuickSync = async () => {
    if (syncing || !syncReady) return;
    setSyncing(true);
    try {
      await syncAllWithGitHub(db);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenPending = () => {
    if (grouped.incomplete.length === 1) {
      onOpenThoughtRecordEdit(grouped.incomplete[0].id, 4);
    } else {
      setPendingSheetOpen(true);
    }
  };

  const renderEntryCard = (item: HomeEntryItem, showDate: boolean) => {
    if (item.kind === 'thought') {
      const r = item.record;
      const preview =
        r.situation.description.trim() || 'Engin lýsing á aðstæðum enn';
      return (
        <button
          key={`thought-${r.id}`}
          type="button"
          onClick={() => onOpenThoughtRecordDetail(r.id)}
          className="hampa-card w-full space-y-2 rounded-[22px] p-4 text-left transition-opacity hover:opacity-90"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-secondary)]">
              {showDate ? `${formatShortIcelandicDate(r.dateKey)} · ` : ''}
              {formatTimeOfDay(r.createdAt)}
            </span>
            <ThoughtStatusBadge record={r} />
          </div>

          {r.situation.title?.trim() && (
            <p className="privacy-text text-sm font-semibold text-[var(--text-primary)]">
              {r.situation.title}
            </p>
          )}
          <p className="privacy-text line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {preview}
          </p>

          {r.emotions.length > 0 && (
            <div className="pt-0.5">
              <EmotionPills
                emotions={r.emotions.map((em) => ({
                  id: em.id,
                  emotionId: em.emotionId,
                  intensity: em.intensityBefore,
                  intensityAfter: em.intensityAfter,
                }))}
                max={4}
                showAfter={r.status === 'completed' && !r.reappraisalSkipped}
                hideIntensity={gentleView}
              />
            </div>
          )}
        </button>
      );
    }

    const m = item.entry;
    return (
      <button
        key={`mood-${m.id}`}
        type="button"
        onClick={() => onOpenQuickMood(m.id)}
        className="hampa-card w-full space-y-2 rounded-[22px] p-4 text-left transition-opacity hover:opacity-90"
      >
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>
            {showDate ? `${formatShortIcelandicDate(m.dateKey)} · ` : ''}
            {formatTimeOfDay(m.createdAt)}
          </span>
          <span>Líðan</span>
        </div>

        <EmotionPills
          emotions={m.emotions}
          max={4}
          hideIntensity={gentleView}
        />

        {m.note.trim() && (
          <p className="privacy-text line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {m.note}
          </p>
        )}
      </button>
    );
  };

  const renderSection = (
    title: string,
    entries: HomeEntryItem[],
    showDate = false,
  ) => {
    if (entries.length === 0) return null;
    return (
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {title}
          </h2>
          {title === 'Í dag' && (
            <button
              type="button"
              onClick={onOpenCalendar}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Allt dagatal ›
            </button>
          )}
        </div>
        <div className="space-y-2.5">
          {entries.map((item) => renderEntryCard(item, showDate))}
        </div>
      </section>
    );
  };

  const hasAnyHistory =
    grouped.today.length > 0 ||
    grouped.yesterday.length > 0 ||
    grouped.thisWeek.length > 0 ||
    grouped.lastWeek.length > 0 ||
    grouped.older.length > 0;

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-6 px-4 pt-5">
      {/* Editorial Header */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            {formatIcelandicDate(todayKey)}
          </p>
          <h1 className="font-editorial mt-0.5 text-[28px] font-normal leading-tight text-[var(--text-primary)]">
            {getGreeting()}
          </h1>
        </div>
        <div className="flex items-center gap-1 pt-1">
          <button
            type="button"
            onClick={() => void handleTogglePrivacy()}
            aria-label={privacyBlur ? 'Slökkva á næðisham' : 'Kveikja á næðisham'}
            title={privacyBlur ? 'Næðishamur virkur' : 'Næðishamur'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              privacyBlur
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            {privacyBlur ? (
              <EyeOff className="h-[18px] w-[18px]" />
            ) : (
              <Eye className="h-[18px] w-[18px]" />
            )}
          </button>

          {syncReady && (
            <button
              type="button"
              onClick={() => void handleQuickSync()}
              disabled={syncing}
              aria-label="Samstilla við GitHub"
              title={
                settings.github?.lastSyncError
                  ? settings.github.lastSyncError
                  : settings.github?.lastSyncedAt
                    ? `Síðast samstillt: ${formatTimeOfDay(settings.github.lastSyncedAt)}`
                    : 'Samstilla við GitHub'
              }
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                settings.github?.lastSyncError
                  ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                  : 'text-[var(--accent)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {syncing ? (
                <RefreshCw className="h-[18px] w-[18px] animate-spin" />
              ) : (
                <Cloud className="h-[18px] w-[18px]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Stillingar"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Borderless 7-day Week Ring Strip */}
      <section aria-label="Vika" className="grid grid-cols-7 gap-1 px-0.5">
        {weekKeys.map((dk, idx) => {
          const isFuture = dk > todayKey;
          const isToday = dk === todayKey;
          const segments = computeDayEmotionBlend(thoughtRecords, quickMoods, dk);
          const hasDiary = diarySet.has(dk);
          return (
            <button
              key={dk}
              type="button"
              disabled={isFuture}
              aria-label={formatIcelandicDate(dk)}
              onClick={() => onOpenDayView(dk)}
              className={`flex flex-col items-center gap-1 rounded-2xl py-1 transition-opacity ${
                isFuture ? 'opacity-35' : 'hover:opacity-80'
              }`}
            >
              <span
                className={`text-xs font-medium ${
                  isToday ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {WEEK_INITIALS[idx]}
              </span>
              <DayEmotionRing
                segments={segments}
                dayNumber={parseDateKey(dk).getDate()}
                size={38}
                isToday={isToday}
                muted={isFuture}
              />
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  hasDiary ? 'bg-[var(--accent)] opacity-75' : 'bg-transparent'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </section>

      {/* Calm Hero Card: Yfirlit dagsins */}
      {latestSummary && (
        <section className="hampa-card space-y-2 rounded-[24px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                Yfirlit dagsins ·{' '}
                {latestSummary.type === 'morning' ? 'Morgunn' : 'Kvöld'} (
                {formatShortIcelandicDate(latestSummary.dateKey)})
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSummaryOpen(true)}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:underline"
            >
              Lesa meira ›
            </button>
          </div>
          <h2 className="font-editorial text-lg font-normal leading-snug text-[var(--text-primary)]">
            {latestSummary.headline}
          </h2>
          {latestSummary.evaluation && !gentleView && (
            <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {latestSummary.evaluation}
            </p>
          )}
          {gentleView && (
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Mjúk sýn er virk — hlustaðu á eigin líðan í dag áður en þú skoðar
              nákvæmar tölur.
            </p>
          )}
        </section>
      )}

      {/* Slim Pending Reappraisal Strip */}
      {grouped.incomplete.length > 0 && (
        <button
          type="button"
          onClick={handleOpenPending}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-opacity hover:opacity-90"
          style={{
            backgroundColor: 'var(--warning-bg)',
            borderColor: 'var(--warning-border)',
            color: 'var(--warning-text)',
          }}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold">
              {grouped.incomplete.length === 1
                ? '1 hugsanaskráning bíður endurmats'
                : `${grouped.incomplete.length} hugsanaskráningar bíða endurmats`}
            </div>
            <div className="privacy-text mt-0.5 truncate text-xs opacity-85">
              {grouped.incomplete[0].situation.title?.trim() ||
                grouped.incomplete[0].situation.description}
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)]">
            Endurmeta
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {/* Integrated Today's Diary Card */}
      <DiaryEditorCard
        key={todayKey}
        dateKey={todayKey}
        title="Dagbók dagsins"
        onOpenSettings={onOpenSettings}
        compact
      />

      {/* Clean Recent Entries Timeline */}
      {hasAnyHistory ? (
        <div className="space-y-5">
          {renderSection('Í dag', grouped.today, false)}
          {renderSection('Í gær', grouped.yesterday, false)}
          {renderSection('Í vikunni', grouped.thisWeek, true)}
          {renderSection('Síðustu viku', grouped.lastWeek, true)}

          {grouped.older.length > 0 && (
            <section className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShowOlder((v) => !v)}
                className="hampa-card flex min-h-[44px] w-full items-center justify-between rounded-2xl px-4 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span>Eldri skráningar ({grouped.older.length})</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${showOlder ? 'rotate-180' : ''}`}
                />
              </button>
              {showOlder && (
                <div className="space-y-2.5">
                  {grouped.older.map((item) => renderEntryCard(item, true))}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <div className="hampa-card rounded-[24px] px-6 py-8 text-center">
          <p className="font-editorial text-lg text-[var(--text-primary)]">
            Velkomin(n) í HAMpa
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Notaðu (+) hnappinn neðst til að skrá líðan, hugsun eða minningu.
          </p>
        </div>
      )}

      {/* Summary Detail BottomSheet */}
      <BottomSheet
        open={summaryOpen && Boolean(latestSummary)}
        onClose={() => setSummaryOpen(false)}
        title={latestSummary?.headline}
        subtitle={
          latestSummary
            ? `Yfirlit dagsins · ${latestSummary.type === 'morning' ? 'Morgunn' : 'Kvöld'} (${formatShortIcelandicDate(latestSummary.dateKey)})`
            : undefined
        }
      >
        {latestSummary && (
          <div className="space-y-4">
            {latestSummary.evaluation && (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {latestSummary.evaluation}
              </p>
            )}
            {latestSummary.recommendations &&
              latestSummary.recommendations.length > 0 && (
                <ul className="space-y-2 text-sm text-[var(--text-primary)]">
                  {latestSummary.recommendations.map((rec, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-[var(--accent)]">•</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              )}
            {latestSummary.bodyMarkdown && (
              <div className="whitespace-pre-wrap rounded-2xl bg-[var(--bg-page)] p-4 text-xs leading-relaxed text-[var(--text-primary)]">
                {latestSummary.bodyMarkdown}
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Pending Reappraisals List Sheet */}
      <BottomSheet
        open={pendingSheetOpen}
        onClose={() => setPendingSheetOpen(false)}
        title="Bíða endurmats"
        subtitle="Veldu skráningu til að halda áfram"
      >
        <div className="divide-y">
          {grouped.incomplete.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setPendingSheetOpen(false);
                onOpenThoughtRecordEdit(r.id, 4);
              }}
              className="flex w-full items-center justify-between gap-3 py-3 text-left transition-opacity hover:opacity-80"
            >
              <div className="min-w-0">
                <div className="text-xs text-[var(--text-secondary)]">
                  {formatShortIcelandicDate(r.dateKey)} · {formatTimeOfDay(r.createdAt)}
                </div>
                <div className="privacy-text mt-0.5 truncate text-sm font-medium text-[var(--text-primary)]">
                  {r.situation.title?.trim() || r.situation.description}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            </button>
          ))}
        </div>
      </BottomSheet>
    </div>
  );
}
