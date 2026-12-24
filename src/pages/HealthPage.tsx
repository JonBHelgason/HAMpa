import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookText,
  RefreshCw,
  Save,
  Scale,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  HealthCharts,
  type HealthTimeframe,
} from '../components/charts/HealthCharts';
import { db, useAppSettings, useHealthCache } from '../db/db';
import {
  isGitHubSyncConfigured,
  mergeWeightEntries,
  parseHealthManagerProCsv,
  pullAllHealthData,
  pushStoryMarkdown,
  pushWeights,
} from '../db/githubSync';
import type { WeightEntry } from '../db/schema';
import { toDateKey } from '../domain/dates';

interface HealthPageProps {
  onOpenSettings: () => void;
}

const TIMEFRAMES: Array<{ id: HealthTimeframe; label: string }> = [
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: '1y', label: '1 ár' },
  { id: '6y', label: '6 ár' },
];

export function HealthPage({ onOpenSettings }: HealthPageProps) {
  const settings = useAppSettings();
  const cache = useHealthCache();
  const diaryEntries = useLiveQuery(() => db.diaryEntries.toArray(), []) ?? [];
  const ghConfigured = isGitHubSyncConfigured(settings);

  const [timeframe, setTimeframe] = useState<HealthTimeframe>('30d');
  const [refreshing, setRefreshing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Weigh-in state
  const [manualDate, setManualDate] = useState(() => toDateKey());
  const [manualKg, setManualKg] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Story editor state
  const [editingStory, setEditingStory] = useState(false);
  const [storyDraft, setStoryDraft] = useState('');
  const [savingStory, setSavingStory] = useState(false);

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
      setErrorMsg('Sláðu inn gilda þyngd í kg (t.d. 95,4).');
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
    if (!ghConfigured) {
      setErrorMsg('Tengdu GitHub í Stillingum til að vista Sögu mína.');
      return;
    }
    setSavingStory(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await pushStoryMarkdown(storyDraft, cache.storySha, db);
      setEditingStory(false);
      setStatusMsg('Saga mín vistuð á GitHub.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Villa við að vista Sögu mína.',
      );
    } finally {
      setSavingStory(false);
    }
  };

  const garminCount = Object.keys(cache.garmin).length;

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Heilsa
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {garminCount > 0
              ? `${garminCount.toLocaleString('is-IS')} Garmin-dagar · ${cache.weights.length} vigtanir`
              : 'Garmin, þyngd og Saga mín'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {ghConfigured ? 'Sækja' : 'Tengja'}
        </button>
      </header>

      {!ghConfigured && (
        <div className="rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-sm text-[var(--warning-text)]">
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

      {statusMsg && (
        <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
          {errorMsg}
        </div>
      )}

      {/* Timeframe selector */}
      <div className="flex rounded-xl border bg-[var(--bg-subtle)] p-1">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            type="button"
            onClick={() => setTimeframe(tf.id)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
              timeframe === tf.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {/* Charts */}
      <HealthCharts
        timeframe={timeframe}
        garmin={cache.garmin}
        weights={cache.weights}
        diaryEntries={diaryEntries}
        milestones={cache.config?.milestones}
      />

      {/* Weight entry & Beurer CSV upload */}
      <section className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Þyngd og Beurer CSV
          </h2>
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
            onClick={handleSaveManualWeight}
            disabled={savingWeight || !manualKg.trim()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> Vista
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Hlaða inn `HealthManagerPro_Export.csv` frá Beurer:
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
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> Velja CSV
          </button>
        </div>
      </section>

      {/* Saga mín Markdown editor */}
      <section className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookText className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Saga mín
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {editingStory ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStoryDraft(cache.storyMarkdown ?? '');
                    setEditingStory(false);
                  }}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  Hætta við
                </button>
                <button
                  type="button"
                  onClick={handleSaveStory}
                  disabled={savingStory}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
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
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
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
            rows={12}
            placeholder="# Saga mín&#10;&#10;Skrifaðu niður það sem þér finnst skipta máli..."
            className="w-full rounded-xl border bg-[var(--bg-page)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        ) : cache.storyMarkdown?.trim() ? (
          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[var(--bg-page)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)]">
            {cache.storyMarkdown}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Saga mín (`docs/saga-min.md`) birtist hér þegar hún hefur verið sótt frá GitHub.
          </p>
        )}
      </section>
    </div>
  );
}
