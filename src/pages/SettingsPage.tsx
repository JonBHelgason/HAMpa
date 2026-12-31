import {
  ArrowLeft,
  Check,
  ChevronDown,
  Cloud,
  CloudSun,
  Download,
  Eye,
  FileText,
  Mail,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  SunMoon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createEmptyTagGroups,
  DEFAULT_TAGS,
  RECOMMENDED_EVENING_HABITS,
  RECOMMENDED_MORNING_HABITS,
  TAG_GROUPS,
  type TagGroupId,
} from '../data/defaults';
import {
  downloadBackupFile,
  exportBackup,
  parseAndValidateBackup,
  restoreBackup,
  type BackupSummary,
} from '../db/backup';
import {
  db,
  ensureSettings,
  getHiddenDefaultTagsSet,
  getVisibleTags,
  useAppSettings,
  useHealthCache,
} from '../db/db';
import {
  DEFAULT_GITHUB_BRANCH,
  DEFAULT_GITHUB_OWNER,
  DEFAULT_GITHUB_REPO,
  isGitHubSyncConfigured,
  pushHealthConfig,
  scheduleAutoSync,
  syncAllWithGitHub,
} from '../db/githubSync';
import type {
  AppSettings,
  HabitPeriod,
  HampaBackupV1,
  RemoteHealthConfig,
  ThemePreference,
} from '../db/schema';
import {
  formatIcelandicDate,
  formatTimeOfDay,
  shiftDateKey,
  toDateKey,
} from '../domain/dates';
import { getHabitPeriod } from '../domain/habits';
import { buildTextExport, shareOrDownloadText } from '../domain/textExport';
import { applyTheme } from '../domain/theme';
import { createId } from '../domain/thoughtRecord';

interface SettingsPageProps {
  onBack: () => void;
}

type SettingsSectionId = 'appearance' | 'tags-habits' | 'sync' | 'export';

export function SettingsPage({ onBack }: SettingsPageProps) {
  const settings = useAppSettings();
  const cache = useHealthCache();

  const [openSection, setOpenSection] = useState<SettingsSectionId | null>('appearance');
  const [newTag, setNewTag] = useState('');
  const [newTagGroup, setNewTagGroup] = useState<TagGroupId>('tema');
  const [newHabit, setNewHabit] = useState('');
  const [newHabitPeriod, setNewHabitPeriod] = useState<HabitPeriod>('morning');
  const [habitDrafts, setHabitDrafts] = useState<Record<string, string>>({});

  // GitHub sync fields
  const [ghOwner, setGhOwner] = useState(DEFAULT_GITHUB_OWNER);
  const [ghRepo, setGhRepo] = useState(DEFAULT_GITHUB_REPO);
  const [ghToken, setGhToken] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [ghLoaded, setGhLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Email digest toggle state
  const [savingDigest, setSavingDigest] = useState(false);

  // Text export state
  const [exportFrom, setExportFrom] = useState(() => shiftDateKey(toDateKey(), -30));
  const [exportTo, setExportTo] = useState(() => toDateKey());
  const [includeHealthInTxt, setIncludeHealthInTxt] = useState(true);

  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [pendingRestore, setPendingRestore] = useState<{
    backup: HampaBackupV1;
    summary: BackupSummary;
  } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    ensureSettings()
      .then((s) => {
        if (!ghLoaded) {
          setGhOwner(s.github?.owner || DEFAULT_GITHUB_OWNER);
          setGhRepo(s.github?.repo || DEFAULT_GITHUB_REPO);
          setGhToken(s.github?.token ?? '');
          setAutoSync(s.github?.autoSync ?? true);
          setGhLoaded(true);
        }
      })
      .catch(() => {});
  }, [ghLoaded]);

  const saveSettingsAndSync = async (next: AppSettings) => {
    await db.settings.put({
      ...next,
      id: 'main',
      updatedAt: new Date().toISOString(),
    });
    scheduleAutoSync(db);
  };

  const handleThemeChange = async (theme: ThemePreference) => {
    const current = await ensureSettings();
    await saveSettingsAndSync({ ...current, theme });
    applyTheme(theme);
  };

  const handleAddTag = async () => {
    const trimmed = newTag.trim();
    if (!trimmed) return;
    const current = await ensureSettings();
    const matchedDefault = DEFAULT_TAGS.find(
      (d) => d.toLowerCase() === trimmed.toLowerCase(),
    );
    const gCustom = current.groupedCustomTags ?? createEmptyTagGroups();
    const gHidden = current.groupedHiddenTags ?? createEmptyTagGroups();
    const nextGroupItems = gCustom[newTagGroup].some(
      (t) => t.toLowerCase() === trimmed.toLowerCase(),
    )
      ? gCustom[newTagGroup]
      : [...gCustom[newTagGroup], trimmed];

    await saveSettingsAndSync({
      ...current,
      hiddenDefaultTags: matchedDefault
        ? current.hiddenDefaultTags.filter((h) => h !== matchedDefault)
        : current.hiddenDefaultTags,
      groupedHiddenTags: matchedDefault
        ? {
            tema: gHidden.tema.filter((h) => h !== matchedDefault),
            folk: gHidden.folk.filter((h) => h !== matchedDefault),
            stadur: gHidden.stadur.filter((h) => h !== matchedDefault),
          }
        : current.groupedHiddenTags,
      customTags: current.customTags.some(
        (c) => c.toLowerCase() === trimmed.toLowerCase(),
      )
        ? current.customTags
        : [...current.customTags, trimmed],
      groupedCustomTags: {
        ...gCustom,
        [newTagGroup]: nextGroupItems,
      },
    });
    setNewTag('');
  };

  const handleHideOrDeleteTag = async (tag: string) => {
    const current = await ensureSettings();
    const gCustom = current.groupedCustomTags ?? createEmptyTagGroups();
    const gHidden = current.groupedHiddenTags ?? createEmptyTagGroups();
    const cleanedGroups = {
      tema: gCustom.tema.filter((t) => t !== tag),
      folk: gCustom.folk.filter((t) => t !== tag),
      stadur: gCustom.stadur.filter((t) => t !== tag),
    };
    if (DEFAULT_TAGS.includes(tag)) {
      const nextGroupedHidden = {
        tema: TAG_GROUPS.find((g) => g.id === 'tema')?.items.includes(tag) && !gHidden.tema.includes(tag)
          ? [...gHidden.tema, tag]
          : gHidden.tema,
        folk: TAG_GROUPS.find((g) => g.id === 'folk')?.items.includes(tag) && !gHidden.folk.includes(tag)
          ? [...gHidden.folk, tag]
          : gHidden.folk,
        stadur: TAG_GROUPS.find((g) => g.id === 'stadur')?.items.includes(tag) && !gHidden.stadur.includes(tag)
          ? [...gHidden.stadur, tag]
          : gHidden.stadur,
      };
      await saveSettingsAndSync({
        ...current,
        hiddenDefaultTags: current.hiddenDefaultTags.includes(tag)
          ? current.hiddenDefaultTags
          : [...current.hiddenDefaultTags, tag],
        groupedCustomTags: cleanedGroups,
        groupedHiddenTags: nextGroupedHidden,
      });
    } else {
      await saveSettingsAndSync({
        ...current,
        customTags: current.customTags.filter((t) => t !== tag),
        groupedCustomTags: cleanedGroups,
      });
    }
  };

  const handleRestoreDefaultTag = async (tag: string) => {
    const current = await ensureSettings();
    const gHidden = current.groupedHiddenTags ?? createEmptyTagGroups();
    await saveSettingsAndSync({
      ...current,
      hiddenDefaultTags: current.hiddenDefaultTags.filter((t) => t !== tag),
      groupedHiddenTags: {
        tema: gHidden.tema.filter((t) => t !== tag),
        folk: gHidden.folk.filter((t) => t !== tag),
        stadur: gHidden.stadur.filter((t) => t !== tag),
      },
    });
  };

  const handleAddHabit = async () => {
    const trimmed = newHabit.trim();
    if (!trimmed) return;
    const current = await ensureSettings();
    await saveSettingsAndSync({
      ...current,
      eveningHabits: [
        ...current.eveningHabits,
        {
          id: `habit-${createId()}`,
          label: trimmed,
          active: true,
          period: newHabitPeriod,
        },
      ],
    });
    setNewHabit('');
  };

  const handleToggleHabitPeriod = async (habitId: string) => {
    const current = await ensureSettings();
    await saveSettingsAndSync({
      ...current,
      eveningHabits: current.eveningHabits.map((h) => {
        if (h.id !== habitId) return h;
        const nextPeriod: HabitPeriod =
          getHabitPeriod(h) === 'morning' ? 'evening' : 'morning';
        return { ...h, period: nextPeriod };
      }),
    });
  };

  const handleRemoveHabit = async (habitId: string) => {
    const current = await ensureSettings();
    await saveSettingsAndSync({
      ...current,
      eveningHabits: current.eveningHabits.filter((h) => h.id !== habitId),
    });
    setHabitDrafts((prev) => {
      const next = { ...prev };
      delete next[habitId];
      return next;
    });
  };

  const handleCommitHabitRename = async (habitId: string, label: string) => {
    const trimmed = label.trim();
    setHabitDrafts((prev) => {
      const next = { ...prev };
      delete next[habitId];
      return next;
    });
    if (!trimmed) return;
    const current = await ensureSettings();
    const existing = current.eveningHabits.find((h) => h.id === habitId);
    if (!existing || existing.label === trimmed) return;
    await saveSettingsAndSync({
      ...current,
      eveningHabits: current.eveningHabits.map((h) =>
        h.id === habitId ? { ...h, label: trimmed } : h,
      ),
    });
  };

  const handleAddRecommendedHabits = async (period: HabitPeriod) => {
    const current = await ensureSettings();
    const templates =
      period === 'morning' ? RECOMMENDED_MORNING_HABITS : RECOMMENDED_EVENING_HABITS;
    const existingIds = new Set(current.eveningHabits.map((h) => h.id));
    const existingLabels = new Set(
      current.eveningHabits.map((h) => h.label.trim().toLowerCase()),
    );
    const additions = templates
      .filter(
        (h) =>
          !existingIds.has(h.id) &&
          !existingLabels.has(h.label.trim().toLowerCase()),
      )
      .map((h) => ({ ...h, period, active: true }));

    if (additions.length === 0) {
      setStatusMessage({
        type: 'ok',
        text:
          period === 'morning'
            ? 'Allar ráðlagðar morgunvenjur eru þegar á listanum.'
            : 'Allar ráðlagðar kvöldvenjur eru þegar á listanum.',
      });
      return;
    }

    await saveSettingsAndSync({
      ...current,
      eveningHabits: [...current.eveningHabits, ...additions],
    });
    setStatusMessage({
      type: 'ok',
      text: `Bætti við ${additions.length} ${
        period === 'morning' ? 'morgunvenjum' : 'kvöldvenjum'
      } í dagbók.`,
    });
  };

  const handleSaveGitHub = async () => {
    const current = await ensureSettings();
    await db.settings.put({
      ...current,
      github: {
        owner: ghOwner.trim() || DEFAULT_GITHUB_OWNER,
        repo: ghRepo.trim() || DEFAULT_GITHUB_REPO,
        branch: current.github?.branch || DEFAULT_GITHUB_BRANCH,
        token: ghToken.trim(),
        autoSync,
        lastSyncedAt: current.github?.lastSyncedAt,
        lastSyncError: undefined,
      },
    });
    setStatusMessage({
      type: 'ok',
      text: ghToken.trim()
        ? 'GitHub-tenging vistuð á þessu tæki (aldrei sett í afrit).'
        : 'Stillingar vistaðar (vantar PAT-lykil til að samstilla).',
    });
  };

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const current = await ensureSettings();
      await db.settings.put({
        ...current,
        github: {
          owner: ghOwner.trim() || DEFAULT_GITHUB_OWNER,
          repo: ghRepo.trim() || DEFAULT_GITHUB_REPO,
          branch: current.github?.branch || DEFAULT_GITHUB_BRANCH,
          token: ghToken.trim(),
          autoSync,
          lastSyncedAt: current.github?.lastSyncedAt,
        },
      });
      const res = await syncAllWithGitHub(db);
      setStatusMessage({
        type: 'ok',
        text: `Samstillt! ${Object.keys(res.cache.garmin).length} Garmin-dagar, ${res.cache.weights.length} vigtanir og ${res.cache.summaries.length} yfirlit.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'GitHub-samstilling mistókst.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleDigest = async (
    field: 'morningEnabled' | 'eveningEnabled',
  ) => {
    if (!isGitHubSyncConfigured(settings)) {
      setStatusMessage({
        type: 'error',
        text: 'Tengdu GitHub fyrst til að stjórna morgun- og kvöldyfirlitum.',
      });
      return;
    }
    setSavingDigest(true);
    try {
      const currentConfig: RemoteHealthConfig = cache.config ?? {
        email: {
          recipient: '',
          morningEnabled: true,
          eveningEnabled: true,
          morningTime: '09:00',
          eveningTime: '20:00',
          timezone: 'Atlantic/Reykjavik',
        },
        milestones: [],
      };
      const updated: RemoteHealthConfig = {
        ...currentConfig,
        email: {
          ...currentConfig.email,
          [field]: !currentConfig.email[field],
        },
      };
      await pushHealthConfig(updated, db);
      setStatusMessage({
        type: 'ok',
        text: 'Stillingar tölvupóstsyfirlita uppfærðar í GitHub (`data/config.json`).',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gat ekki uppfært config.json.',
      });
    } finally {
      setSavingDigest(false);
    }
  };

  const handleTextExport = async () => {
    const [thoughtRecords, quickMoods, diaryEntries] = await Promise.all([
      db.thoughtRecords.toArray(),
      db.quickMoods.toArray(),
      db.diaryEntries.toArray(),
    ]);
    const txt = buildTextExport({
      fromDateKey: exportFrom,
      toDateKey: exportTo,
      thoughtRecords,
      quickMoods,
      diaryEntries,
      includeHealthSummary: includeHealthInTxt,
      garmin: cache.garmin,
      weights: cache.weights,
    });
    const mode = await shareOrDownloadText(
      txt,
      `hampa-yfirlit-${exportFrom}-${exportTo}.txt`,
      `HAMpa yfirlit (${exportFrom} – ${exportTo})`,
    );
    setStatusMessage({
      type: 'ok',
      text:
        mode === 'shared'
          ? 'Textayfirlit sent í deilingarglugga.'
          : 'Textaskrá (.txt) sótt.',
    });
  };

  const handleExport = async () => {
    const backup = await exportBackup(db);
    downloadBackupFile(backup, toDateKey());
    setStatusMessage({
      type: 'ok',
      text: 'Afrit sótt sem JSON-skrá (án GitHub-lykils).',
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseAndValidateBackup(text);
    if (!parsed.ok) {
      setStatusMessage({ type: 'error', text: parsed.error });
      return;
    }
    setStatusMessage(null);
    setConfirmReplace(false);
    setPendingRestore({ backup: parsed.backup, summary: parsed.summary });
  };

  const handleConfirmRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    await restoreBackup(db, pendingRestore.backup, mode);
    const updated = await ensureSettings();
    applyTheme(updated.theme);
    setPendingRestore(null);
    setConfirmReplace(false);
    setStatusMessage({
      type: 'ok',
      text:
        mode === 'merge'
          ? 'Afrit sameinað við núverandi gögn.'
          : 'Allt endurheimt úr afriti.',
    });
  };

  const visibleTags = getVisibleTags(settings);
  const hiddenDefaultTags = Array.from(getHiddenDefaultTagsSet(settings));
  const digestEmail = cache.config?.email;

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-4">
      <header className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Til baka</span>
        </button>
        <h1 className="text-lg font-bold text-[var(--text-primary)]">
          Stillingar
        </h1>
        <div className="w-[82px]" />
      </header>

      {statusMessage && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMessage.type === 'error'
              ? 'border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]'
              : 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Loka"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Útlit, næðishamur og mjúk sýn */}
      <section className="hampa-card overflow-hidden rounded-[24px]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((prev) => (prev === 'appearance' ? null : 'appearance'))
          }
          className="flex w-full items-center justify-between gap-3 p-5 text-left"
        >
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Útlit, næðishamur og mjúk sýn
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {settings.theme === 'auto'
                ? 'Sjálfvirkt (Morgunn/Kvöld)'
                : settings.theme === 'dark'
                  ? 'Dökkt þema'
                  : settings.theme === 'light'
                    ? 'Ljóst þema'
                    : 'Fylgir kerfi'}
              {settings.privacyBlur ? ' · Næðishamur virkur' : ''}
              {settings.gentleView ? ' · Mjúk sýn virk' : ''}
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              openSection === 'appearance' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openSection === 'appearance' && (
          <div className="space-y-4 border-t px-5 pb-5 pt-4">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { id: 'auto', label: 'Sjálfvirkt', Icon: SunMoon },
                    { id: 'light', label: 'Ljóst', Icon: Sun },
                    { id: 'dark', label: 'Dökkt', Icon: Moon },
                    { id: 'system', label: 'Kerfi', Icon: Monitor },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = settings.theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void handleThemeChange(id)}
                      aria-pressed={active}
                      className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              {settings.theme === 'auto' && (
                <p className="px-1 text-[11px] text-[var(--text-secondary)]">
                  Morgunn (ljóst) kl. 05:00–15:59 · Kvöld (dökkt) kl. 16:00–04:59.
                  Skiptir líka strax þegar þú skiptir á milli Morguns og Kvölds á „Í dag“.
                </p>
              )}
            </div>

            <div className="divide-y rounded-2xl bg-[var(--bg-page)] px-4">
              <label className="flex cursor-pointer items-center justify-between gap-3 py-3">
                <div className="flex items-start gap-2.5">
                  <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Næðishamur (óskýr texti)
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Hylur viðkvæmar hugsanir og athugasemdir á almannafæri.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(settings.privacyBlur)}
                  onChange={async (e) => {
                    const current = await ensureSettings();
                    await saveSettingsAndSync({
                      ...current,
                      privacyBlur: e.target.checked,
                    });
                  }}
                  className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-3">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Mjúk sýn (Gentle View)
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Felur tölulegar einkunnir og stig á kvíðadögum.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(settings.gentleView)}
                  onChange={async (e) => {
                    const current = await ensureSettings();
                    await saveSettingsAndSync({
                      ...current,
                      gentleView: e.target.checked,
                    });
                  }}
                  className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-3">
                <div className="flex items-start gap-2.5">
                  <CloudSun className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Sjálfvirkt veður við skráningu
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Skráir núverandi veður sjálfkrafa (Open-Meteo) við nýjar færslur.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoWeather !== false}
                  onChange={async (e) => {
                    const current = await ensureSettings();
                    await saveSettingsAndSync({
                      ...current,
                      autoWeather: e.target.checked,
                    });
                  }}
                  className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>
        )}
      </section>

      {/* 2. Merki og venjur */}
      <section className="hampa-card overflow-hidden rounded-[24px]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((prev) => (prev === 'tags-habits' ? null : 'tags-habits'))
          }
          className="flex w-full items-center justify-between gap-3 p-5 text-left"
        >
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Merki og venjur
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {visibleTags.length} merki ·{' '}
              {settings.eveningHabits.filter((h) => h.active).length} virkar venjur
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              openSection === 'tags-habits' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openSection === 'tags-habits' && (
          <div className="space-y-6 border-t px-5 pb-5 pt-4">
            {/* Morning & Evening Habits */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Venjur í dagbók
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  1-smells gátmerki (gert / sleppt / ógert). Ýttu á sól/tungl til að
                  færa venju milli morguns og kvölds — eldri saga helst óskert.
                </p>
              </div>

              {(['morning', 'evening'] as const).map((period) => {
                const isMorning = period === 'morning';
                const groupHabits = settings.eveningHabits.filter(
                  (h) => h.active && getHabitPeriod(h) === period,
                );
                return (
                  <div key={period} className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      {isMorning ? (
                        <Sun className="h-3.5 w-3.5 text-[#E59A2E]" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 text-[#8173CE]" />
                      )}
                      <span>{isMorning ? 'Morgunvenjur' : 'Kvöldvenjur'}</span>
                    </div>

                    {groupHabits.length === 0 ? (
                      <p className="rounded-xl bg-[var(--bg-page)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                        {isMorning
                          ? 'Engar morgunvenjur enn.'
                          : 'Engar kvöldvenjur enn.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {groupHabits.map((habit) => (
                          <div key={habit.id} className="space-y-1">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={habitDrafts[habit.id] ?? habit.label}
                                onChange={(e) =>
                                  setHabitDrafts((prev) => ({
                                    ...prev,
                                    [habit.id]: e.target.value,
                                  }))
                                }
                                onBlur={() => {
                                  const draft = habitDrafts[habit.id];
                                  if (draft !== undefined) {
                                    void handleCommitHabitRename(habit.id, draft);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label={`Heiti venju ${habit.label}`}
                                className="min-h-[42px] flex-1 rounded-xl border bg-[var(--bg-page)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void handleToggleHabitPeriod(habit.id)}
                                title={
                                  isMorning
                                    ? 'Færa í kvöldvenjur'
                                    : 'Færa í morgunvenjur'
                                }
                                aria-label={
                                  isMorning
                                    ? `Færa ${habit.label} í kvöldvenjur`
                                    : `Færa ${habit.label} í morgunvenjur`
                                }
                                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[var(--bg-page)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                              >
                                {isMorning ? (
                                  <Moon className="h-4 w-4 text-[#8173CE]" />
                                ) : (
                                  <Sun className="h-4 w-4 text-[#E59A2E]" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveHabit(habit.id)}
                                aria-label={`Fjarlægja ${habit.label}`}
                                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[var(--bg-page)] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            {habit.autoRule && (
                              <p className="pl-1 text-[11px] font-medium text-[var(--accent)]">
                                Sjálfvirk Garmin-tenging:{' '}
                                {habit.autoRule.metric === 'steps'
                                  ? `${habit.autoRule.minValue.toLocaleString('is-IS')}+ skref`
                                  : `${habit.autoRule.minValue}+ klst. svefn`}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="space-y-2 border-t pt-3">
                <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => setNewHabitPeriod('morning')}
                    aria-pressed={newHabitPeriod === 'morning'}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                      newHabitPeriod === 'morning'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5 text-[#E59A2E]" />
                    Morgunn
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewHabitPeriod('evening')}
                    aria-pressed={newHabitPeriod === 'evening'}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                      newHabitPeriod === 'evening'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5 text-[#8173CE]" />
                    Kvöld
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newHabit}
                    onChange={(e) => setNewHabit(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddHabit();
                      }
                    }}
                    placeholder={
                      newHabitPeriod === 'morning'
                        ? 'Ný morgunvenja (t.d. Vatnsglas)...'
                        : 'Ný kvöldvenja (t.d. Útivera)...'
                    }
                    className="min-h-[42px] flex-1 rounded-xl border bg-[var(--bg-page)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddHabit()}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Bæta við</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleAddRecommendedHabits('morning')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] hover:opacity-85"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>+ Ráðlagðar morgunvenjur</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddRecommendedHabits('evening')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] hover:opacity-85"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>+ Ráðlagðar kvöldvenjur</span>
                </button>
              </div>
            </div>

            {/* Tags */}
            <div className="space-y-3 border-t pt-5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Merki (Dálkur 1)
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Flokkuð í Þema, Fólk og Staður. Gamlar skráningar halda sínum
                  merkjum.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {visibleTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-page)] px-3 py-1 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => void handleHideOrDeleteTag(tag)}
                      aria-label={`Eyða eða fela ${tag}`}
                      className="rounded p-0.5 text-[var(--text-secondary)] hover:text-[var(--danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>

              {hiddenDefaultTags.length > 0 && (
                <div className="space-y-1.5 rounded-2xl bg-[var(--bg-page)] p-3">
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Falin sjálfgefin merki:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {hiddenDefaultTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => void handleRestoreDefaultTag(tag)}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{tag}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <select
                  value={newTagGroup}
                  onChange={(e) => setNewTagGroup(e.target.value as TagGroupId)}
                  aria-label="Merkjaflokkur"
                  className="min-h-[42px] rounded-xl border bg-[var(--bg-page)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  {TAG_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddTag();
                    }
                  }}
                  placeholder="Nýtt merki..."
                  className="min-h-[42px] flex-1 rounded-xl border bg-[var(--bg-page)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleAddTag()}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Bæta við</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. GitHub-samstilling og tölvupóstsyfirlit */}
      <section className="hampa-card overflow-hidden rounded-[24px]">
        <button
          type="button"
          onClick={() => setOpenSection((prev) => (prev === 'sync' ? null : 'sync'))}
          className="flex w-full items-center justify-between gap-3 p-5 text-left"
        >
          <div className="flex items-center gap-2.5">
            <Cloud className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                GitHub-samstilling og tölvupóstsyfirlit
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {isGitHubSyncConfigured(settings)
                  ? settings.github?.lastSyncedAt
                    ? `Tengt · síðast samstillt kl. ${formatTimeOfDay(settings.github.lastSyncedAt)}`
                    : 'Tengt'
                  : 'Ekki tengt enn'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              openSection === 'sync' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openSection === 'sync' && (
          <div className="space-y-4 border-t px-5 pb-5 pt-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Fine-grained PAT-lykill með <strong>Contents: Read and write</strong>{' '}
              eingöngu á `heilsugogn`. Geymdur aðeins á þessu tæki (aldrei í afritum).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="gh-owner"
                  className="block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Notandi (owner)
                </label>
                <input
                  id="gh-owner"
                  type="text"
                  value={ghOwner}
                  onChange={(e) => setGhOwner(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border bg-[var(--bg-page)] px-3 text-xs text-[var(--text-primary)]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="gh-repo"
                  className="block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Repo
                </label>
                <input
                  id="gh-repo"
                  type="text"
                  value={ghRepo}
                  onChange={(e) => setGhRepo(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border bg-[var(--bg-page)] px-3 text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gh-token"
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                GitHub Fine-grained Token (PAT)
              </label>
              <input
                id="gh-token"
                type="password"
                value={ghToken}
                onChange={(e) => setGhToken(e.target.value)}
                placeholder="github_pat_..."
                className="min-h-[42px] w-full rounded-xl border bg-[var(--bg-page)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
              <span>Samstilla sjálfkrafa við vistun</span>
            </label>

            {settings.github?.lastSyncError && (
              <p className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                {settings.github.lastSyncError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleSaveGitHub()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-page)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Check className="h-4 w-4" />
                <span>Vista tengingu</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSyncNow()}
                disabled={syncing || !ghToken.trim()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Samstilli...' : 'Samstilla núna'}</span>
              </button>
            </div>

            {/* Digest Toggles */}
            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                <Mail className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Morgun- og kvöldyfirlit (Gmail)</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Netfang: <strong>{digestEmail?.recipient || 'ekki stillt'}</strong>
              </p>
              <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-xs font-medium">
                <span>Morgunyfirlit ({digestEmail?.morningTime ?? '09:00'})</span>
                <input
                  type="checkbox"
                  checked={digestEmail?.morningEnabled ?? true}
                  disabled={savingDigest || !isGitHubSyncConfigured(settings)}
                  onChange={() => void handleToggleDigest('morningEnabled')}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-xs font-medium">
                <span>Kvöldyfirlit ({digestEmail?.eveningTime ?? '20:00'})</span>
                <input
                  type="checkbox"
                  checked={digestEmail?.eveningEnabled ?? true}
                  disabled={savingDigest || !isGitHubSyncConfigured(settings)}
                  onChange={() => void handleToggleDigest('eveningEnabled')}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>
        )}
      </section>

      {/* 4. Útflutningur og afrit */}
      <section className="hampa-card overflow-hidden rounded-[24px]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((prev) => (prev === 'export' ? null : 'export'))
          }
          className="flex w-full items-center justify-between gap-3 p-5 text-left"
        >
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Útflutningur fyrir sálfræðing og afrit
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Textayfirlit (.txt) og JSON-afritun/endurheimt
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              openSection === 'export' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openSection === 'export' && (
          <div className="space-y-5 border-t px-5 pb-5 pt-4">
            {/* Text Export */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="export-from"
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Frá
                  </label>
                  <input
                    id="export-from"
                    type="date"
                    value={exportFrom}
                    onChange={(e) => setExportFrom(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border bg-[var(--bg-page)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="export-to"
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Til
                  </label>
                  <input
                    id="export-to"
                    type="date"
                    value={exportTo}
                    onChange={(e) => setExportTo(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border bg-[var(--bg-page)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={includeHealthInTxt}
                  onChange={(e) => setIncludeHealthInTxt(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Hafa með stutt Garmin- og þyngdaryfirlit</span>
              </label>
              <button
                type="button"
                onClick={() => void handleTextExport()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--bg-page)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4 text-[var(--accent)]" />
                <span>Deila / sækja .txt yfirlit</span>
              </button>
            </div>

            {/* Backup & Restore */}
            <div className="space-y-3 border-t pt-4">
              <p className="text-xs text-[var(--text-secondary)]">
                JSON-afrit inniheldur aldrei GitHub-lykilinn þinn (PAT).
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                >
                  <Download className="h-4 w-4" />
                  <span>Sækja afrit (JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--bg-page)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Upload className="h-4 w-4" />
                  <span>Endurheimta úr afriti</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Restore Preview Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-modal-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border bg-[var(--bg-surface)] p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <h2
                id="restore-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Endurheimta úr afriti
              </h2>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                aria-label="Loka"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 rounded-xl border bg-[var(--bg-page)] p-3.5 text-xs text-[var(--text-primary)]">
              {pendingRestore.summary.sourceLabel && (
                <p className="mb-1">
                  <span className="inline-block rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                    {pendingRestore.summary.sourceLabel}
                  </span>
                </p>
              )}
              <p>
                <strong>Dagsetning afrits:</strong>{' '}
                {formatIcelandicDate(
                  toDateKey(new Date(pendingRestore.summary.exportedAt)),
                )}
              </p>
              <p>
                <strong>Hugsanaskráningar:</strong>{' '}
                {pendingRestore.summary.thoughtRecordsCount}
              </p>
              <p>
                <strong>Líðanarskráningar:</strong>{' '}
                {pendingRestore.summary.quickMoodsCount}
              </p>
              <p>
                <strong>Dagbókarfærslur:</strong>{' '}
                {pendingRestore.summary.diaryEntriesCount}
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleConfirmRestore('merge')}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
              >
                <Check className="h-4 w-4" />
                <span>Sameina við núverandi gögn (mælt með)</span>
              </button>

              {!confirmReplace ? (
                <button
                  type="button"
                  onClick={() => setConfirmReplace(true)}
                  className="flex min-h-[46px] w-full items-center justify-center rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 text-sm font-semibold text-[var(--danger)]"
                >
                  Yfirskrifa allt...
                </button>
              ) : (
                <div className="space-y-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3">
                  <p className="text-xs font-medium text-[var(--danger)]">
                    Þetta eyðir öllum núverandi gögnum í þessum vafra og setur
                    afritið í staðinn. Ertu viss?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(false)}
                      className="min-h-[40px] flex-1 rounded-lg border bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)]"
                    >
                      Hætta við
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmRestore('replace')}
                      className="min-h-[40px] flex-1 rounded-lg bg-[var(--danger)] text-xs font-semibold text-white"
                    >
                      Já, yfirskrifa allt
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
