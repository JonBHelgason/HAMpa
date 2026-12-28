import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Link2,
  Lock,
  Plus,
  SkipForward,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmotionWheelPicker } from '../components/wheel/EmotionWheelPicker';
import {
  createEmptyTagGroups,
  flattenTagGroups,
  TAG_GROUPS,
  type TagGroupId,
} from '../data/defaults';
import { COGNITIVE_DISTORTIONS } from '../data/distortions';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../data/emotionWheel';
import { GUIDING_PROMPTS } from '../data/prompts';
import {
  clearDeletionTombstone,
  db,
  ensureSettings,
  recordDeletion,
  useAppSettings,
} from '../db/db';
import { scheduleAutoSync } from '../db/githubSync';
import type { TagGroupMap, ThoughtRecord } from '../db/schema';
import {
  formatShortIcelandicDate,
  formatTimeOfDay,
  toDateKey,
} from '../domain/dates';
import {
  addThought,
  canUnlockColumn4,
  createEmptyThoughtRecord,
  createId,
  isColumn1Complete,
  isColumn2Complete,
  isColumn3Complete,
  isRecordCompletelyEmpty,
  linkThoughts,
  recalculateStatus,
  removeThought,
  unlinkThought,
} from '../domain/thoughtRecord';

interface ThoughtRecordPageProps {
  recordId: string | null;
  initialColumn?: 1 | 2 | 3 | 4;
  initialDateKey?: string;
  openInPager?: boolean;
  onBack: () => void;
}

function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ThoughtRecordPage({
  recordId,
  initialColumn = 1,
  initialDateKey,
  openInPager = false,
  onBack,
}: ThoughtRecordPageProps) {
  const settings = useAppSettings();

  const [loaded, setLoaded] = useState(recordId === null);
  const [record, setRecord] = useState<ThoughtRecord>(() => {
    const base = createEmptyThoughtRecord();
    if (initialDateKey) {
      const d = new Date(`${initialDateKey}T12:00:00`);
      if (!Number.isNaN(d.getTime())) {
        return {
          ...base,
          dateKey: initialDateKey,
          createdAt: d.toISOString(),
        };
      }
    }
    return base;
  });

  const [viewMode, setViewMode] = useState<'overview' | 'pager'>(
    openInPager ? 'pager' : 'overview',
  );
  const [activeCol, setActiveCol] = useState<1 | 2 | 3 | 4>(initialColumn);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  // Column 1 tag add input per group
  const [tagDrafts, setTagDrafts] = useState<Record<TagGroupId, string>>({
    tema: '',
    folk: '',
    stadur: '',
  });
  const [editingTags, setEditingTags] = useState(false);

  // Column 4 linking + distortion picker sheet
  const [linkMode, setLinkMode] = useState(false);
  const [linkSelection, setLinkSelection] = useState<string[]>([]);
  const [distortionSheetGroupId, setDistortionSheetGroupId] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Confirmations
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);

  const pagerRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef<ThoughtRecord>(record);
  const persistedRef = useRef<boolean>(recordId !== null);
  const deletedRef = useRef<boolean>(false);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    ensureSettings().catch(() => {});
  }, []);

  useEffect(() => {
    if (!recordId) return;
    let active = true;
    db.thoughtRecords.get(recordId).then((existing) => {
      if (!active) return;
      if (existing) {
        const normalized: ThoughtRecord = {
          ...existing,
          emotions: existing.emotions.map((em) => ({
            ...em,
            intensityBefore: normalizeIntensityTo10(em.intensityBefore),
            ...(typeof em.intensityAfter === 'number'
              ? { intensityAfter: normalizeIntensityTo10(em.intensityAfter) }
              : {}),
          })),
        };
        setRecord(normalized);
        latestRef.current = normalized;
        persistedRef.current = true;
        if (initialColumn === 4 && !canUnlockColumn4(normalized)) {
          setActiveCol(1);
        }
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [recordId, initialColumn]);

  const writeRecordNow = useCallback(async (candidate: ThoughtRecord) => {
    if (deletedRef.current) return;
    if (isRecordCompletelyEmpty(candidate)) {
      if (persistedRef.current) {
        await recordDeletion('thoughtRecords', candidate.id, db);
        persistedRef.current = false;
        scheduleAutoSync(db);
      }
      return;
    }
    setSaveState('saving');
    await db.transaction('rw', db.thoughtRecords, db.tombstones, async () => {
      await db.thoughtRecords.put(candidate);
      await clearDeletionTombstone('thoughtRecords', candidate.id, db);
    });
    persistedRef.current = true;
    setSaveState('saved');
    scheduleAutoSync(db);
  }, []);

  const scheduleAutosave = useCallback(
    (next: ThoughtRecord, immediate = false) => {
      latestRef.current = next;
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (immediate) {
        void writeRecordNow(next);
        return;
      }
      setSaveState('saving');
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        void writeRecordNow(latestRef.current);
      }, 250);
    },
    [writeRecordNow],
  );

  useEffect(() => {
    return () => {
      const hadPending = debounceRef.current !== null;
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (!hadPending || deletedRef.current) return;
      const latest = latestRef.current;
      if (isRecordCompletelyEmpty(latest)) {
        if (persistedRef.current) {
          void recordDeletion('thoughtRecords', latest.id, db).then(() =>
            scheduleAutoSync(db),
          );
        }
      } else {
        void db
          .transaction('rw', db.thoughtRecords, db.tombstones, async () => {
            await db.thoughtRecords.put(latest);
            await clearDeletionTombstone('thoughtRecords', latest.id, db);
          })
          .then(() => scheduleAutoSync(db));
      }
    };
  }, []);

  const updateRecord = useCallback(
    (updater: (prev: ThoughtRecord) => ThoughtRecord, immediate = false) => {
      setRecord((prev) => {
        const draft = updater(prev);
        const next: ThoughtRecord = {
          ...draft,
          updatedAt: new Date().toISOString(),
          status: recalculateStatus(draft),
        };
        scheduleAutosave(next, immediate);
        return next;
      });
    },
    [scheduleAutosave],
  );

  // Scroll pager to selected column when entering pager mode
  useEffect(() => {
    if (viewMode !== 'pager' || !pagerRef.current) return;
    const width = pagerRef.current.clientWidth;
    if (width > 0) {
      pagerRef.current.scrollTo({
        left: (activeCol - 1) * width,
        behavior: 'auto',
      });
    }
  }, [viewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seed one thought box when visiting Column 3 if empty
  useEffect(() => {
    if (loaded && viewMode === 'pager' && activeCol === 3 && record.thoughts.length === 0) {
      setRecord((prev) => {
        if (prev.thoughts.length > 0) return prev;
        const seeded = addThought(prev, '', 50);
        latestRef.current = seeded;
        return seeded;
      });
    }
  }, [loaded, viewMode, activeCol, record.thoughts.length]);

  const col1Done = isColumn1Complete(record);
  const col2Done = isColumn2Complete(record);
  const col3Done = isColumn3Complete(record);
  const col4Unlocked = canUnlockColumn4(record);

  const openColumn = (col: 1 | 2 | 3 | 4) => {
    if (col === 4 && !col4Unlocked) {
      const missing: string[] = [];
      if (!col1Done) missing.push('1. Aðstæður');
      if (!col2Done) missing.push('2. Tilfinning');
      if (!col3Done) missing.push('3. Hugsun');
      setLockNotice(`Endurmat opnast þegar þú hefur fyllt út: ${missing.join(', ')}.`);
      return;
    }
    setLockNotice(null);
    setActiveCol(col);
    if (viewMode === 'overview') {
      setViewMode('pager');
    } else if (pagerRef.current) {
      pagerRef.current.scrollTo({
        left: (col - 1) * pagerRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const handlePagerScroll = () => {
    const el = pagerRef.current;
    if (!el || el.clientWidth === 0) return;
    const rawIdx = Math.round(el.scrollLeft / el.clientWidth) + 1;
    const clamped = Math.max(1, Math.min(4, rawIdx)) as 1 | 2 | 3 | 4;
    if (clamped === 4 && !col4Unlocked) {
      el.scrollTo({ left: 2 * el.clientWidth, behavior: 'smooth' });
      setActiveCol(3);
      return;
    }
    if (clamped !== activeCol) {
      setActiveCol(clamped);
    }
  };

  // Derive active tag groups for this record
  const currentTagGroups: TagGroupMap = useMemo(() => {
    if (record.situation.tagGroups) return record.situation.tagGroups;
    const derived = createEmptyTagGroups();
    for (const tag of record.situation.tags) {
      const found = TAG_GROUPS.find((g) => g.items.includes(tag));
      const key = found?.id ?? 'tema';
      if (!derived[key].includes(tag)) derived[key].push(tag);
    }
    return derived;
  }, [record.situation.tagGroups, record.situation.tags]);

  const toggleGroupedTag = (groupId: TagGroupId, tag: string) => {
    updateRecord((prev) => {
      const base: TagGroupMap = prev.situation.tagGroups ?? {
        tema: [...currentTagGroups.tema],
        folk: [...currentTagGroups.folk],
        stadur: [...currentTagGroups.stadur],
      };
      const exists = base[groupId].includes(tag);
      const nextGroups: TagGroupMap = {
        ...base,
        [groupId]: exists
          ? base[groupId].filter((t) => t !== tag)
          : [...base[groupId], tag],
      };
      return {
        ...prev,
        situation: {
          ...prev.situation,
          tagGroups: nextGroups,
          tags: flattenTagGroups(nextGroups),
        },
      };
    }, true);
  };

  const handleAddCustomGroupedTag = async (groupId: TagGroupId) => {
    const trimmed = tagDrafts[groupId].trim();
    if (!trimmed) return;
    const currentSettings = await ensureSettings();
    const gCustom = currentSettings.groupedCustomTags ?? createEmptyTagGroups();
    const gHidden = currentSettings.groupedHiddenTags ?? createEmptyTagGroups();
    const nowIso = new Date().toISOString();
    await db.settings.put({
      ...currentSettings,
      updatedAt: nowIso,
      hiddenDefaultTags: currentSettings.hiddenDefaultTags.filter(
        (h) => h.toLowerCase() !== trimmed.toLowerCase(),
      ),
      groupedHiddenTags: {
        ...gHidden,
        [groupId]: gHidden[groupId].filter(
          (h) => h.toLowerCase() !== trimmed.toLowerCase(),
        ),
      },
      customTags: currentSettings.customTags.some(
        (t) => t.toLowerCase() === trimmed.toLowerCase(),
      )
        ? currentSettings.customTags
        : [...currentSettings.customTags, trimmed],
      groupedCustomTags: {
        ...gCustom,
        [groupId]: gCustom[groupId].some(
          (t) => t.toLowerCase() === trimmed.toLowerCase(),
        )
          ? gCustom[groupId]
          : [...gCustom[groupId], trimmed],
      },
    });
    scheduleAutoSync(db);
    if (!currentTagGroups[groupId].includes(trimmed)) {
      toggleGroupedTag(groupId, trimmed);
    }
    setTagDrafts((prev) => ({ ...prev, [groupId]: '' }));
  };

  const handleDeleteTagFromSettings = async (groupId: TagGroupId, tag: string) => {
    const currentSettings = await ensureSettings();
    const gCustom = currentSettings.groupedCustomTags ?? createEmptyTagGroups();
    const gHidden = currentSettings.groupedHiddenTags ?? createEmptyTagGroups();
    const isDefault = TAG_GROUPS.find((g) => g.id === groupId)?.items.includes(tag);
    const nextGroupedHidden = isDefault
      ? {
          ...gHidden,
          [groupId]: gHidden[groupId].includes(tag)
            ? gHidden[groupId]
            : [...gHidden[groupId], tag],
        }
      : gHidden;
    const groupsWithTag = TAG_GROUPS.filter((g) => g.items.includes(tag));
    const hiddenInAllGroups =
      Boolean(isDefault) &&
      groupsWithTag.every((g) => nextGroupedHidden[g.id].includes(tag));

    await db.settings.put({
      ...currentSettings,
      updatedAt: new Date().toISOString(),
      customTags: currentSettings.customTags.filter((t) => t !== tag),
      groupedCustomTags: {
        ...gCustom,
        [groupId]: gCustom[groupId].filter((t) => t !== tag),
      },
      hiddenDefaultTags: hiddenInAllGroups
        ? currentSettings.hiddenDefaultTags.includes(tag)
          ? currentSettings.hiddenDefaultTags
          : [...currentSettings.hiddenDefaultTags, tag]
        : currentSettings.hiddenDefaultTags,
      groupedHiddenTags: nextGroupedHidden,
    });
    scheduleAutoSync(db);
  };

  // Column 2 emotion handlers (1-10)
  const handleToggleEmotion = (emotionId: string) => {
    updateRecord((prev) => {
      const existing = prev.emotions.find((e) => e.emotionId === emotionId);
      const emotions = existing
        ? prev.emotions.filter((e) => e.emotionId !== emotionId)
        : [...prev.emotions, { id: createId(), emotionId, intensityBefore: 5 }];
      return { ...prev, emotions };
    }, true);
  };

  const handleChangeEmotionIntensity = (itemId: string, intensity: number) => {
    updateRecord((prev) => ({
      ...prev,
      emotions: prev.emotions.map((e) =>
        e.id === itemId
          ? { ...e, intensityBefore: normalizeIntensityTo10(intensity) }
          : e,
      ),
    }));
  };

  const handleRemoveEmotion = (itemId: string) => {
    updateRecord(
      (prev) => ({
        ...prev,
        emotions: prev.emotions.filter((e) => e.id !== itemId),
      }),
      true,
    );
  };

  const handleChangeEmotionAfter = (itemId: string, intensityAfter: number) => {
    updateRecord((prev) => ({
      ...prev,
      emotions: prev.emotions.map((e) =>
        e.id === itemId
          ? { ...e, intensityAfter: normalizeIntensityTo10(intensityAfter) }
          : e,
      ),
    }));
  };

  const handleDateTimeChange = (value: string) => {
    if (!value) return;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return;
    updateRecord(
      (prev) => ({
        ...prev,
        dateKey: value.slice(0, 10),
        createdAt: d.toISOString(),
      }),
      true,
    );
  };

  const handleComplete = async () => {
    const finished: ThoughtRecord = {
      ...record,
      status: 'completed',
      reappraisalSkipped: false,
      updatedAt: new Date().toISOString(),
    };
    await writeRecordNow(finished);
    onBack();
  };

  const handleSkipReappraisal = async () => {
    const skipped: ThoughtRecord = {
      ...record,
      status: 'completed',
      reappraisalSkipped: true,
      updatedAt: new Date().toISOString(),
    };
    await writeRecordNow(skipped);
    onBack();
  };

  const handleDelete = async () => {
    deletedRef.current = true;
    await recordDeletion('thoughtRecords', record.id, db);
    scheduleAutoSync(db);
    onBack();
  };

  const handleToggleDistortion = (groupId: string, distortionId: string) => {
    updateRecord((prev) => ({
      ...prev,
      thoughtGroups: prev.thoughtGroups.map((g) => {
        if (g.id !== groupId) return g;
        const exists = g.distortionIds.includes(distortionId);
        return {
          ...g,
          distortionIds: exists
            ? g.distortionIds.filter((id) => id !== distortionId)
            : [...g.distortionIds, distortionId],
        };
      }),
    }), true);
  };

  const handleApplyLink = () => {
    if (linkSelection.length >= 2) {
      updateRecord((prev) => linkThoughts(prev, linkSelection), true);
    }
    setLinkSelection([]);
    setLinkMode(false);
  };

  if (!loaded) {
    return (
      <div className="page-shell mx-auto max-w-2xl px-4 pt-6 text-sm text-[var(--text-secondary)]">
        Hleð skráningu...
      </div>
    );
  }

  const colMeta = [
    {
      num: 1 as const,
      title: 'Aðstæður',
      done: col1Done,
      summary:
        record.situation.title?.trim() ||
        record.situation.description.trim() ||
        'Hvað gerðist, hvar og með hverjum?',
    },
    {
      num: 2 as const,
      title: 'Tilfinningar',
      done: col2Done,
      summary:
        record.emotions.length > 0
          ? record.emotions
              .map(
                (e) =>
                  `${resolveEmotionDisplay(e.emotionId).label} (${normalizeIntensityTo10(e.intensityBefore)})`,
              )
              .join(', ')
          : 'Hvaða tilfinning kviknaði? (1–10)',
    },
    {
      num: 3 as const,
      title: 'Hugsanir',
      done: col3Done,
      summary: (() => {
        const nonEmpty = record.thoughts.filter((t) => t.text.trim());
        return nonEmpty.length > 0
          ? `${nonEmpty.length} ${nonEmpty.length === 1 ? 'hugsun' : 'hugsanir'}: „${nonEmpty[0].text.trim().slice(0, 60)}“`
          : 'Hvað kom upp í huga þér?';
      })(),
    },
    {
      num: 4 as const,
      title: 'Endurmat',
      done: record.status === 'completed',
      locked: !col4Unlocked,
      summary: !col4Unlocked
        ? 'Læst þar til dálkar 1–3 eru klárir'
        : record.status === 'completed'
          ? 'Endurmati lokið'
          : 'Skoða hugsanavillur og annað sjónarhorn',
    },
  ];

  // OVERVIEW MODE (4-card column overview from hugsanaskra)
  if (viewMode === 'overview') {
    const timestampLabel = `${
      record.dateKey === toDateKey() ? 'Í dag' : formatShortIcelandicDate(record.dateKey)
    } · ${formatTimeOfDay(record.createdAt)}`;

    return (
      <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-85"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Til baka</span>
          </button>
          <div className="text-center">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {saveState === 'saving'
                ? 'Vista...'
                : saveState === 'saved'
                  ? 'Vistað'
                  : 'Hugsanaskráning'}
            </div>
            <button
              type="button"
              onClick={() => setShowDatePicker((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
            >
              <span>{timestampLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showDatePicker ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            aria-label="Eyða skráningu"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </header>

        {showDatePicker && (
          <div className="hampa-card space-y-1.5 rounded-2xl p-4">
            <label
              htmlFor="record-datetime"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Dagsetning og tími
            </label>
            <input
              id="record-datetime"
              type="datetime-local"
              value={toLocalDatetimeValue(record.createdAt)}
              onChange={(e) => handleDateTimeChange(e.target.value)}
              className="w-full rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>
        )}

        {lockNotice && (
          <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--warning-text)]">
            {lockNotice}
          </div>
        )}

        <div className="space-y-3">
          {colMeta.map((col) => (
            <button
              key={col.num}
              type="button"
              onClick={() => openColumn(col.num)}
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border bg-[var(--bg-surface)] p-4 text-left transition-colors ${
                col.locked
                  ? 'opacity-65'
                  : 'hover:border-[var(--accent)]/60 hover:bg-[var(--bg-subtle)]/40'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      col.done
                        ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    {col.done ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : col.locked ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      col.num
                    )}
                  </span>
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    {col.title}
                  </span>
                </div>
                <p className="line-clamp-2 pl-8 text-xs text-[var(--text-secondary)]">
                  {col.summary}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
            </button>
          ))}
        </div>

        {col4Unlocked && record.status !== 'completed' && (
          <button
            type="button"
            onClick={() => openColumn(4)}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-text)]"
          >
            <span>Fara í endurmat</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        )}

        <ConfirmDialog
          open={showDeleteConfirm}
          title="Eyða skráningu?"
          description="Þessari hugsanaskráningu verður eytt varanlega."
          confirmLabel="Eyða"
          danger
          onConfirm={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      </div>
    );
  }

  // PAGER MODE (horizontal CSS scroll-snap with 4 bottom dots)
  return (
    <div className="page-shell flex min-h-[calc(100dvh-4.5rem)] flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b bg-[var(--bg-page)]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setViewMode('overview')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)]"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Yfirlit</span>
          </button>
          <span className="text-sm font-bold text-[var(--text-primary)]">
            {activeCol} · {colMeta[activeCol - 1].title}
          </span>
          <span className="min-w-[54px] text-right text-[11px] font-medium text-[var(--text-secondary)]">
            {saveState === 'saving'
              ? 'Vista...'
              : saveState === 'saved'
                ? 'Vistað'
                : ''}
          </span>
        </div>
      </header>

      {/* Scroll-snap horizontal pager */}
      <div
        ref={pagerRef}
        onScroll={handlePagerScroll}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto scroll-smooth"
        style={{ scrollbarWidth: 'none' }}
      >
        {/* COLUMN 1: Aðstæður */}
        <section className="w-full shrink-0 snap-center px-4 py-4">
          <div className="mx-auto max-w-2xl space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Skrifaðu lýsingu á aðstæðunum eða þeim atvikum sem höfðu áhrif á líðan þína.
            </p>

            <div className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
              <div className="space-y-1">
                <label
                  htmlFor="sit-title"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Titill (stutt)
                </label>
                <input
                  id="sit-title"
                  type="text"
                  value={record.situation.title ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateRecord((prev) => ({
                      ...prev,
                      situation: { ...prev.situation, title: val },
                    }));
                  }}
                  placeholder="T.d. Veikindi heima, fundur í vinnunni..."
                  className="w-full rounded-xl border bg-[var(--bg-page)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="sit-desc"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Lýsing
                </label>
                <textarea
                  id="sit-desc"
                  rows={4}
                  value={record.situation.description}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateRecord((prev) => ({
                      ...prev,
                      situation: { ...prev.situation, description: val },
                    }));
                  }}
                  placeholder="Hvar varstu, hvenær og hvað gerðist?"
                  className="w-full rounded-xl border bg-[var(--bg-page)] p-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {/* Grouped Tags: Þema, Fólk, Staður */}
            <div className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                  Merki
                </span>
                <button
                  type="button"
                  onClick={() => setEditingTags((v) => !v)}
                  className="text-xs font-semibold text-[var(--accent)]"
                >
                  {editingTags ? 'Lokið' : 'Breyta lista'}
                </button>
              </div>

              {TAG_GROUPS.map((group) => {
                const hidden = new Set([
                  ...(settings.groupedHiddenTags?.[group.id] ?? []),
                  ...settings.hiddenDefaultTags,
                ]);
                const custom = settings.groupedCustomTags?.[group.id] ?? [];
                const groupedCustomAll = new Set(
                  settings.groupedCustomTags
                    ? [
                        ...settings.groupedCustomTags.tema,
                        ...settings.groupedCustomTags.folk,
                        ...settings.groupedCustomTags.stadur,
                      ]
                    : [],
                );
                const legacyUngrouped =
                  group.id === 'tema'
                    ? settings.customTags.filter((t) => !groupedCustomAll.has(t))
                    : [];
                const allTags = Array.from(
                  new Set([
                    ...group.items.filter((t) => !hidden.has(t)),
                    ...custom,
                    ...legacyUngrouped,
                    ...currentTagGroups[group.id],
                  ]),
                );
                return (
                  <div key={group.id} className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      {group.title}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {allTags.map((tag) => {
                        const active = currentTagGroups[group.id].includes(tag);
                        return (
                          <span key={tag} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => toggleGroupedTag(group.id, tag)}
                              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                                  : 'bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              {tag}
                            </button>
                            {editingTags && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteTagFromSettings(group.id, tag)
                                }
                                aria-label={`Fjarlægja merki ${tag}`}
                                className="ml-0.5 rounded-full p-0.5 text-[var(--danger)]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                    {editingTags && (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={tagDrafts[group.id]}
                          onChange={(e) =>
                            setTagDrafts((prev) => ({
                              ...prev,
                              [group.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddCustomGroupedTag(group.id);
                            }
                          }}
                          placeholder={`Nýtt í ${group.title}...`}
                          className="flex-1 rounded-lg border bg-[var(--bg-page)] px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddCustomGroupedTag(group.id)}
                          className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-semibold"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* COLUMN 2: Tilfinningar */}
        <section className="w-full shrink-0 snap-center px-4 py-4">
          <div className="mx-auto max-w-2xl space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Hvaða tilfinning kviknaði? Meta má styrkinn á skalanum 1–10.
            </p>
            <EmotionWheelPicker
              selected={record.emotions.map((e) => ({
                id: e.id,
                emotionId: e.emotionId,
                intensity: e.intensityBefore,
              }))}
              onToggleEmotion={handleToggleEmotion}
              onChangeIntensity={handleChangeEmotionIntensity}
              onRemoveEmotion={handleRemoveEmotion}
            />
          </div>
        </section>

        {/* COLUMN 3: Hugsanir */}
        <section className="w-full shrink-0 snap-center px-4 py-4">
          <div className="mx-auto max-w-2xl space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Hvað kom upp í huga þér? Skráðu eina eða fleiri sjálfvirkar hugsanir.
            </p>
            <div className="space-y-3">
              {record.thoughts.map((t, idx) => (
                <div
                  key={t.id}
                  className="space-y-2 rounded-2xl border bg-[var(--bg-surface)] p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Hugsun {idx + 1}
                    </span>
                    {record.thoughts.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRecord((prev) => removeThought(prev, t.id), true)
                        }
                        aria-label="Eyða hugsun"
                        className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={t.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateRecord((prev) => ({
                        ...prev,
                        thoughts: prev.thoughts.map((x) =>
                          x.id === t.id ? { ...x, text: val } : x,
                        ),
                      }));
                    }}
                    placeholder="T.d. „Ég næ aldrei tökum á þessu...“"
                    className="w-full rounded-xl border bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                updateRecord((prev) => addThought(prev, '', 50), true)
              }
              className="flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed bg-[var(--bg-surface)] text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
            >
              <Plus className="h-4 w-4" /> Bæta við hugsun
            </button>
          </div>
        </section>

        {/* COLUMN 4: Endurmat */}
        <section className="w-full shrink-0 snap-center px-4 py-4">
          <div className="mx-auto max-w-2xl space-y-4">
            {!col4Unlocked ? (
              <div className="rounded-2xl border border-dashed bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)]">
                Fylltu út aðstæður, tilfinningu og hugsun til að opna endurmat.
              </div>
            ) : (
              <>
                {record.thoughts.filter((t) => t.text.trim()).length >= 2 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-[var(--bg-surface)] px-3 py-2">
                    <span className="text-xs text-[var(--text-secondary)]">
                      {linkMode
                        ? 'Veldu 2+ hugsanir til að tengja saman:'
                        : 'Eru tvær hugsanir um sama hlutinn?'}
                    </span>
                    <div className="flex gap-1.5">
                      {linkMode ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setLinkMode(false);
                              setLinkSelection([]);
                            }}
                            className="rounded-lg border px-2.5 py-1 text-xs"
                          >
                            Hætta við
                          </button>
                          <button
                            type="button"
                            onClick={handleApplyLink}
                            disabled={linkSelection.length < 2}
                            className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-40"
                          >
                            Tengja ({linkSelection.length})
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLinkMode(true)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold text-[var(--accent)]"
                        >
                          <Link2 className="h-3.5 w-3.5" /> Tengja hugsanir
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {record.thoughtGroups.map((group, gIdx) => {
                  const groupThoughts = record.thoughts.filter(
                    (t) => t.groupId === group.id && t.text.trim(),
                  );
                  if (groupThoughts.length === 0) return null;

                  return (
                    <div
                      key={group.id}
                      className="space-y-4 rounded-2xl border bg-[var(--bg-surface)] p-4"
                    >
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                          Hugsun {gIdx + 1}
                        </div>
                        {groupThoughts.map((t) => {
                          const isPickedForLink = linkSelection.includes(t.id);
                          return (
                            <div
                              key={t.id}
                              className="space-y-1.5 rounded-xl bg-[var(--bg-page)] p-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <label className="flex items-start gap-2 text-sm font-medium italic text-[var(--text-primary)]">
                                  {linkMode && (
                                    <input
                                      type="checkbox"
                                      checked={isPickedForLink}
                                      onChange={() =>
                                        setLinkSelection((prev) =>
                                          isPickedForLink
                                            ? prev.filter((id) => id !== t.id)
                                            : [...prev, t.id],
                                        )
                                      }
                                      className="mt-1 h-4 w-4 accent-[var(--accent)]"
                                    />
                                  )}
                                  <span>„{t.text}“</span>
                                </label>
                                {groupThoughts.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRecord(
                                        (prev) => unlinkThought(prev, t.id),
                                        true,
                                      )
                                    }
                                    aria-label="Aftengja hugsun"
                                    className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                                  >
                                    <Unlink className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              {/* Emotion link chips */}
                              {record.emotions.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {record.emotions.map((em) => {
                                    const d = resolveEmotionDisplay(em.emotionId);
                                    const active = t.linkedEmotionId === em.id;
                                    return (
                                      <button
                                        key={em.id}
                                        type="button"
                                        onClick={() =>
                                          updateRecord((prev) => ({
                                            ...prev,
                                            thoughts: prev.thoughts.map((x) =>
                                              x.id === t.id
                                                ? {
                                                    ...x,
                                                    linkedEmotionId: active
                                                      ? undefined
                                                      : em.id,
                                                  }
                                                : x,
                                            ),
                                          }), true)
                                        }
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                          active
                                            ? 'border-[var(--text-primary)] text-[#1f1c18]'
                                            : 'border-transparent bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                        }`}
                                        style={
                                          active
                                            ? { backgroundColor: d.wheelFill }
                                            : undefined
                                        }
                                      >
                                        {d.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Belief before / after (0-100%) */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[var(--text-secondary)]">Trú fyrir</span>
                            <strong className="tabular-nums">{group.beliefBefore}%</strong>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            aria-label={`Trú fyrir hugsun ${gIdx + 1}`}
                            value={group.beliefBefore}
                            onPointerDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              updateRecord((prev) => ({
                                ...prev,
                                thoughtGroups: prev.thoughtGroups.map((g) =>
                                  g.id === group.id ? { ...g, beliefBefore: val } : g,
                                ),
                              }));
                            }}
                            className="hampa-slider w-full"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[var(--text-secondary)]">Trú eftir</span>
                            <strong className="tabular-nums">
                              {typeof group.beliefAfter === 'number'
                                ? `${group.beliefAfter}%`
                                : '–'}
                            </strong>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            aria-label={`Trú eftir hugsun ${gIdx + 1}`}
                            value={group.beliefAfter ?? group.beliefBefore}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              if (typeof group.beliefAfter !== 'number') {
                                updateRecord((prev) => ({
                                  ...prev,
                                  thoughtGroups: prev.thoughtGroups.map((g) =>
                                    g.id === group.id && typeof g.beliefAfter !== 'number'
                                      ? { ...g, beliefAfter: g.beliefBefore }
                                      : g,
                                  ),
                                }));
                              }
                            }}
                            onTouchStart={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              updateRecord((prev) => ({
                                ...prev,
                                thoughtGroups: prev.thoughtGroups.map((g) =>
                                  g.id === group.id ? { ...g, beliefAfter: val } : g,
                                ),
                              }));
                            }}
                            className="hampa-slider w-full"
                          />
                        </div>
                      </div>

                      {/* 13 Cognitive Distortions (BottomSheet Checklist) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            Hugsanavillur
                          </span>
                          <button
                            type="button"
                            onClick={() => setDistortionSheetGroupId(group.id)}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)] hover:opacity-85"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>
                              {group.distortionIds.length > 0
                                ? `Breyta (${group.distortionIds.length})`
                                : 'Velja hugsanavillur'}
                            </span>
                          </button>
                        </div>
                        {group.distortionIds.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {group.distortionIds.map((id) => {
                              const dist = COGNITIVE_DISTORTIONS.find((d) => d.id === id);
                              if (!dist) return null;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => handleToggleDistortion(group.id, id)}
                                  className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:opacity-80"
                                >
                                  <span>{dist.name}</span>
                                  <X className="h-3 w-3 text-[var(--text-secondary)]" />
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-[var(--text-secondary)]">
                            Engin hugsanavilla valin — smelltu til að skoða listann með stuttum útskýringum.
                          </p>
                        )}
                      </div>

                      {/* Simplified 2 hugsanaskra prompts */}
                      <div className="space-y-3">
                        {GUIDING_PROMPTS.map((p) => {
                          const isLjos = p.id === 'ljos';
                          const val =
                            group.promptAnswers[p.id] ??
                            (p.id === 'efa'
                              ? (group.promptAnswers.rok ?? '')
                              : isLjos
                                ? group.balancedThought
                                : '');
                          return (
                            <div key={p.id} className="space-y-1">
                              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                                {p.question}
                              </label>
                              <textarea
                                rows={2}
                                value={val}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  updateRecord((prev) => ({
                                    ...prev,
                                    thoughtGroups: prev.thoughtGroups.map((g) =>
                                      g.id === group.id
                                        ? {
                                            ...g,
                                            promptAnswers: {
                                              ...g.promptAnswers,
                                              [p.id]: nextVal,
                                            },
                                            ...(isLjos
                                              ? { balancedThought: nextVal }
                                              : {}),
                                          }
                                        : g,
                                    ),
                                  }));
                                }}
                                placeholder={p.placeholder}
                                className="w-full rounded-xl border bg-[var(--bg-page)] p-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Meta líðan aftur (1-10) */}
                {record.emotions.length > 0 && (
                  <div className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4">
                    <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                      Meta líðan aftur (1–10)
                    </div>
                    {record.emotions.map((em) => {
                      const d = resolveEmotionDisplay(em.emotionId);
                      const before = normalizeIntensityTo10(em.intensityBefore);
                      const after =
                        typeof em.intensityAfter === 'number'
                          ? normalizeIntensityTo10(em.intensityAfter)
                          : before;
                      return (
                        <div key={em.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                              <span
                                className="h-3 w-3 rounded-full border border-black/15"
                                style={{ backgroundColor: d.ringColor }}
                              />
                              {d.label}
                            </span>
                            <span className="tabular-nums text-[var(--text-secondary)]">
                              {before} →{' '}
                              <strong className="text-[var(--text-primary)]">
                                {typeof em.intensityAfter === 'number'
                                  ? after
                                  : '–'}
                              </strong>
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            step={1}
                            aria-label={`Styrkur eftir fyrir ${d.label}`}
                            value={after}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              if (typeof em.intensityAfter !== 'number') {
                                handleChangeEmotionAfter(em.id, before);
                              }
                            }}
                            onTouchStart={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              handleChangeEmotionAfter(em.id, Number(e.target.value))
                            }
                            className="hampa-slider w-full"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-2 pb-4">
                  <button
                    type="button"
                    onClick={() => void handleComplete()}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-text)]"
                  >
                    <Check className="h-5 w-5" />
                    <span>Ljúka skráningu</span>
                  </button>
                  {record.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => setShowSkipConfirm(true)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      <SkipForward className="h-4 w-4" />
                      <span>Sleppa endurmati í bili</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Bottom dot indicator */}
      <div className="sticky bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-center gap-2.5 bg-[var(--bg-page)]/90 py-2.5 backdrop-blur-sm">
        {([1, 2, 3, 4] as const).map((n) => {
          const active = activeCol === n;
          const locked = n === 4 && !col4Unlocked;
          return (
            <button
              key={n}
              type="button"
              onClick={() => openColumn(n)}
              aria-label={`Dálkur ${n}: ${colMeta[n - 1].title}`}
              className={`h-2.5 rounded-full transition-all ${
                active
                  ? 'w-7 bg-[var(--accent)]'
                  : locked
                    ? 'w-2.5 bg-[var(--border)] opacity-50'
                    : 'w-2.5 bg-[var(--border)] hover:bg-[var(--text-secondary)]'
              }`}
            />
          );
        })}
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Eyða skráningu?"
        description="Þessari hugsanaskráningu verður eytt varanlega."
        confirmLabel="Eyða"
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
      <ConfirmDialog
        open={showSkipConfirm}
        title="Sleppa endurmati?"
        description="Skráningin verður merkt sem lokið án endurmats. Þú getur alltaf breytt henni seinna."
        confirmLabel="Sleppa og ljúka"
        onConfirm={handleSkipReappraisal}
        onCancel={() => setShowSkipConfirm(false)}
      />

      <BottomSheet
        open={distortionSheetGroupId !== null}
        onClose={() => setDistortionSheetGroupId(null)}
        title="Hugsanavillur"
        subtitle="Veldu allar sem eiga við"
      >
        {(() => {
          const activeGroup = record.thoughtGroups.find(
            (g) => g.id === distortionSheetGroupId,
          );
          if (!activeGroup) return null;
          return (
            <div className="space-y-4">
              <div className="divide-y rounded-2xl border bg-[var(--bg-page)]">
                {COGNITIVE_DISTORTIONS.map((dist) => {
                  const selected = activeGroup.distortionIds.includes(dist.id);
                  return (
                    <button
                      key={dist.id}
                      type="button"
                      onClick={() => handleToggleDistortion(activeGroup.id, dist.id)}
                      className="flex w-full items-start gap-3 p-3.5 text-left transition-opacity hover:opacity-85"
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-strong)] bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={2.8} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {dist.name}
                        </div>
                        <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                          {dist.shortDescription}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setDistortionSheetGroupId(null)}
                className="min-h-[46px] w-full rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)]"
              >
                Lokið
              </button>
            </div>
          );
        })()}
      </BottomSheet>
    </div>
  );
}
