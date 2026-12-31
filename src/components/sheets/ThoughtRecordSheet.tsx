import { Check, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { COGNITIVE_DISTORTIONS, getDistortionById } from '../../data/distortions';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../../data/emotionWheel';
import { db, getVisibleTags, recordDeletion, useAppSettings } from '../../db/db';
import { scheduleAutoSync } from '../../db/githubSync';
import type { ThoughtRecord } from '../../db/schema';
import {
  formatShortIcelandicDate,
  formatTimeOfDay,
  toDateKey,
  toLocalDatetimeValue,
} from '../../domain/dates';
import {
  createEmptyThoughtGroup,
  createEmptyThoughtRecord,
  createId,
  recalculateStatus,
} from '../../domain/thoughtRecord';
import { fetchCurrentWeather } from '../../domain/weather';
import { BottomSheet } from '../ui/BottomSheet';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DistortionIcon } from '../ui/DistortionIcon';
import { IntensitySlider } from '../ui/IntensitySlider';
import { WeatherBadge } from '../ui/WeatherBadge';
import { MoodMeterPicker } from '../wheel/MoodMeterPicker';

export type ThoughtSheetMode = 'catch' | 'reappraise';

interface ThoughtRecordSheetProps {
  open: boolean;
  recordId: string | null;
  initialMode: ThoughtSheetMode;
  initialDateKey?: string;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}

function makeInitialRecord(initialDateKey?: string): ThoughtRecord {
  const now = new Date();
  const createdDate =
    initialDateKey && initialDateKey !== toDateKey(now)
      ? new Date(`${initialDateKey}T12:00:00`)
      : now;
  const base = createEmptyThoughtRecord(createdDate);
  const group = createEmptyThoughtGroup(60);
  return {
    ...base,
    dateKey: initialDateKey ?? base.dateKey,
    thoughts: [{ id: createId(), text: '', groupId: group.id }],
    thoughtGroups: [group],
  };
}

function ensurePrimaryThoughtAndGroup(record: ThoughtRecord): ThoughtRecord {
  if (record.thoughtGroups.length === 0) {
    const group = createEmptyThoughtGroup(60);
    return {
      ...record,
      thoughts: [{ id: createId(), text: '', groupId: group.id }],
      thoughtGroups: [group],
    };
  }
  if (record.thoughts.length === 0) {
    const groupId = record.thoughtGroups[0].id;
    return {
      ...record,
      thoughts: [{ id: createId(), text: '', groupId }],
    };
  }
  return record;
}

const TOP_DISTORTIONS_COUNT = 5;

export function ThoughtRecordSheet({
  open,
  recordId,
  initialMode,
  initialDateKey,
  onClose,
  onSaved,
}: ThoughtRecordSheetProps) {
  const settings = useAppSettings();
  const autoWeather = settings.autoWeather !== false;
  const visibleTags = useMemo(() => getVisibleTags(settings), [settings]);

  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<ThoughtSheetMode>(initialMode);
  const [record, setRecord] = useState<ThoughtRecord>(() =>
    makeInitialRecord(initialDateKey),
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [showAllDistortions, setShowAllDistortions] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setShowDatePicker(false);
    setErrorMsg(null);
    let active = true;
    if (!recordId) {
      const fresh = makeInitialRecord(initialDateKey);
      setRecord(fresh);
      setShowTags(false);
      setShowAllDistortions(false);
      setLoaded(true);
      if (autoWeather && fresh.dateKey === toDateKey()) {
        fetchCurrentWeather().then((weather) => {
          if (!active || !weather) return;
          setRecord((prev) => (prev.weather ? prev : { ...prev, weather }));
        });
      }
      return () => {
        active = false;
      };
    }
    setLoaded(false);
    db.thoughtRecords.get(recordId).then((existing) => {
      if (!active) return;
      if (existing) {
        const normalized: ThoughtRecord = ensurePrimaryThoughtAndGroup({
          ...existing,
          emotions: existing.emotions.map((em) => ({
            ...em,
            intensityBefore: normalizeIntensityTo10(em.intensityBefore),
            ...(typeof em.intensityAfter === 'number'
              ? { intensityAfter: normalizeIntensityTo10(em.intensityAfter) }
              : {}),
          })),
        });
        setRecord(normalized);
        setShowTags(normalized.situation.tags.length > 0);
        const topIds = new Set(
          COGNITIVE_DISTORTIONS.slice(0, TOP_DISTORTIONS_COUNT).map((d) => d.id),
        );
        const hasExtraSelected = (
          normalized.thoughtGroups[0]?.distortionIds ?? []
        ).some((id) => !topIds.has(id));
        setShowAllDistortions(hasExtraSelected);
      } else {
        setRecord(makeInitialRecord(initialDateKey));
        setShowTags(false);
        setShowAllDistortions(false);
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [open, recordId, initialMode, initialDateKey, autoWeather]);

  const primaryGroup = record.thoughtGroups[0];
  const primaryThoughtText = record.thoughts
    .map((t) => t.text)
    .filter((t) => t.trim().length > 0)
    .join(' / ');
  const firstThought = record.thoughts[0];

  const handleToggleEmotion = (emotionId: string) => {
    setErrorMsg(null);
    setRecord((prev) => {
      const exists = prev.emotions.find((e) => e.emotionId === emotionId);
      const emotions = exists
        ? prev.emotions.filter((e) => e.emotionId !== emotionId)
        : [
            ...prev.emotions,
            { id: createId(), emotionId, intensityBefore: 6 },
          ];
      return { ...prev, emotions };
    });
  };

  const handleRemoveEmotion = (id: string) => {
    setRecord((prev) => ({
      ...prev,
      emotions: prev.emotions.filter((e) => e.id !== id),
    }));
  };

  const handleChangeIntensityBefore = (id: string, intensity: number) => {
    setRecord((prev) => ({
      ...prev,
      emotions: prev.emotions.map((e) =>
        e.id === id
          ? { ...e, intensityBefore: normalizeIntensityTo10(intensity) }
          : e,
      ),
    }));
  };

  const handleChangeIntensityAfter = (id: string, intensity: number) => {
    setRecord((prev) => ({
      ...prev,
      emotions: prev.emotions.map((e) =>
        e.id === id
          ? { ...e, intensityAfter: normalizeIntensityTo10(intensity) }
          : e,
      ),
    }));
  };

  const handleDateTimeChange = (value: string) => {
    if (!value) return;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return;
    setRecord((prev) => ({
      ...prev,
      dateKey: value.slice(0, 10),
      createdAt: d.toISOString(),
    }));
  };

  const handleToggleTag = (tag: string) => {
    setRecord((prev) => {
      const has = prev.situation.tags.includes(tag);
      return {
        ...prev,
        situation: {
          ...prev.situation,
          tags: has
            ? prev.situation.tags.filter((t) => t !== tag)
            : [...prev.situation.tags, tag],
        },
      };
    });
  };

  const handleThoughtTextChange = (text: string) => {
    setErrorMsg(null);
    setRecord((prev) => {
      const ensured = ensurePrimaryThoughtAndGroup(prev);
      return {
        ...ensured,
        thoughts: ensured.thoughts.map((t, idx) =>
          idx === 0 ? { ...t, text } : t,
        ),
      };
    });
  };

  const handleToggleDistortion = (distortionId: string) => {
    setRecord((prev) => {
      const ensured = ensurePrimaryThoughtAndGroup(prev);
      return {
        ...ensured,
        thoughtGroups: ensured.thoughtGroups.map((g, idx) => {
          if (idx !== 0) return g;
          const exists = g.distortionIds.includes(distortionId);
          return {
            ...g,
            distortionIds: exists
              ? g.distortionIds.filter((id) => id !== distortionId)
              : [...g.distortionIds, distortionId],
          };
        }),
      };
    });
  };

  const handleBalancedThoughtChange = (text: string) => {
    setRecord((prev) => {
      const ensured = ensurePrimaryThoughtAndGroup(prev);
      return {
        ...ensured,
        thoughtGroups: ensured.thoughtGroups.map((g, idx) =>
          idx === 0
            ? {
                ...g,
                balancedThought: text,
                promptAnswers: { ...g.promptAnswers, ljos: text },
              }
            : g,
        ),
      };
    });
  };

  const buildSavableRecord = (override?: Partial<ThoughtRecord>): ThoughtRecord => {
    const title = record.situation.title?.trim() ?? '';
    const desc = record.situation.description.trim();
    const ensured = ensurePrimaryThoughtAndGroup({
      ...record,
      ...override,
      situation: {
        ...record.situation,
        ...(override?.situation ?? {}),
        title: title || undefined,
        description: desc || title,
      },
      updatedAt: new Date().toISOString(),
    });
    return {
      ...ensured,
      status: override?.status ?? recalculateStatus(ensured),
    };
  };

  const handleSaveCatch = async (goToReappraise: boolean) => {
    const hasTitleOrDesc = Boolean(
      record.situation.title?.trim() || record.situation.description.trim(),
    );
    const hasThought = record.thoughts.some((t) => t.text.trim().length > 0);
    if (!hasTitleOrDesc && !hasThought) {
      setErrorMsg('Skrifaðu stuttan titil eða hugsun áður en þú vistar.');
      return;
    }

    const toSave = buildSavableRecord();
    await db.thoughtRecords.put(toSave);
    scheduleAutoSync(db);
    setRecord(toSave);

    if (goToReappraise) {
      setErrorMsg(null);
      setMode('reappraise');
      return;
    }

    onSaved?.(
      toSave.status === 'incomplete'
        ? 'Hugsun gripin — bíður endurmats ✓'
        : 'Hugsanaskráning vistuð ✓',
    );
    onClose();
  };

  const handleCompleteReappraisal = async (skipped = false) => {
    const toSave = buildSavableRecord({
      status: 'completed',
      reappraisalSkipped: skipped,
    });
    await db.thoughtRecords.put(toSave);
    scheduleAutoSync(db);
    onSaved?.(skipped ? 'Skráningu lokið án endurmats' : 'Endurmati lokið ✓');
    onClose();
  };

  const handleDelete = async () => {
    if (recordId) {
      await recordDeletion('thoughtRecords', recordId, db);
      scheduleAutoSync(db);
      onSaved?.('Skráningu eytt');
    }
    setShowDeleteConfirm(false);
    onClose();
  };

  const timestampLabel = `${
    record.dateKey === toDateKey() ? 'Í dag' : formatShortIcelandicDate(record.dateKey)
  } · ${formatTimeOfDay(record.createdAt)}`;

  const selectedDistortions = primaryGroup?.distortionIds ?? [];
  const selectedLegacyDistortions = selectedDistortions
    .filter((id) => !COGNITIVE_DISTORTIONS.some((d) => d.id === id))
    .map((id) => getDistortionById(id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));
  const displayedDistortions = showAllDistortions
    ? [...COGNITIVE_DISTORTIONS, ...selectedLegacyDistortions]
    : COGNITIVE_DISTORTIONS.slice(0, TOP_DISTORTIONS_COUNT);
  const balancedValue =
    primaryGroup?.balancedThought || primaryGroup?.promptAnswers.ljos || '';

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        subtitle={
          mode === 'catch' ? 'Stig 1 · Grípa strax (~1 mín.)' : 'Endurmat'
        }
        title={mode === 'catch' ? 'Hvað kom upp?' : 'Skoða í rólegheitum'}
      >
        {!loaded ? (
          <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
            Hleð...
          </p>
        ) : mode === 'catch' ? (
          <div className="space-y-4">
            {/* Compact Timestamp + Weather + Optional Delete */}
            <div className="-mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDatePicker((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
                >
                  <span>{timestampLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showDatePicker ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {record.weather && (
                  <WeatherBadge
                    weather={record.weather}
                    variant="pill"
                    onRemove={() =>
                      setRecord((prev) => ({
                        ...prev,
                        weather: undefined,
                      }))
                    }
                  />
                )}
              </div>
              {recordId && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  aria-label="Eyða skráningu"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Eyða</span>
                </button>
              )}
            </div>

            {showDatePicker && (
              <input
                type="datetime-local"
                value={toLocalDatetimeValue(record.createdAt)}
                onChange={(e) => handleDateTimeChange(e.target.value)}
                aria-label="Dagsetning og tími"
                className="w-full rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            )}

            {/* Situation Title */}
            <input
              type="text"
              value={record.situation.title ?? ''}
              onChange={(e) => {
                setErrorMsg(null);
                setRecord((prev) => ({
                  ...prev,
                  situation: {
                    ...prev.situation,
                    title: e.target.value,
                    description:
                      prev.situation.description === (prev.situation.title ?? '')
                        ? e.target.value
                        : prev.situation.description,
                  },
                }));
              }}
              placeholder="Stuttur titill / aðstæður (t.d. Símtal við yfirmann)..."
              className="w-full rounded-2xl border bg-[var(--bg-page)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />

            {/* 4-Quadrant Mood Meter Picker (1–3 emotions) */}
            <MoodMeterPicker
              selected={record.emotions.map((em) => ({
                id: em.id,
                emotionId: em.emotionId,
                intensity: em.intensityBefore,
              }))}
              onToggleEmotion={handleToggleEmotion}
              onRemoveEmotion={handleRemoveEmotion}
              onChangeIntensity={handleChangeIntensityBefore}
              maxSelections={3}
            />

            {/* Automatic Thought */}
            <textarea
              rows={3}
              value={firstThought?.text ?? ''}
              onChange={(e) => handleThoughtTextChange(e.target.value)}
              placeholder="Hvaða hugsun skaut upp kollinum?"
              className="w-full rounded-2xl border bg-[var(--bg-page)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />

            {/* Collapsible Optional Tags */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowTags((v) => !v)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {showTags
                  ? 'Fela merki'
                  : record.situation.tags.length > 0
                    ? `Merki (${record.situation.tags.length}) ▾`
                    : '+ Merki (valfrjálst)'}
              </button>
              {showTags && (
                <div className="flex flex-wrap gap-1.5">
                  {visibleTags.map((tag) => {
                    const active = record.situation.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        aria-pressed={active}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
                {errorMsg}
              </p>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveCatch(false)}
                className="min-h-[46px] w-full rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Vista og endurmeta síðar
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCatch(true)}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-full text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                <span>Endurmeta strax</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          /* MODE: REAPPRAISE (mockup-exact!) */
          <div className="space-y-4">
            {/* Automatic Thought Display Card */}
            <div className="space-y-1 rounded-2xl border bg-[var(--bg-page)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Sjálfvirk hugsun
                </span>
                <button
                  type="button"
                  onClick={() => setMode('catch')}
                  className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                >
                  Breyta
                </button>
              </div>
              {record.situation.title?.trim() && (
                <p className="privacy-text text-xs font-semibold text-[var(--text-primary)]">
                  {record.situation.title}
                </p>
              )}
              <p className="privacy-text text-xs leading-relaxed text-[var(--text-primary)]">
                {primaryThoughtText
                  ? `„${primaryThoughtText}“`
                  : record.situation.description.trim() &&
                      record.situation.description.trim() !==
                        record.situation.title?.trim()
                    ? record.situation.description
                    : 'Engin hugsun skráð enn.'}
              </p>
            </div>

            {/* Cognitive Distortions Checklist (5 common + Show all 10) */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Hugsanavillur (veldu ef á við)
              </div>
              <div className="divide-y overflow-hidden rounded-2xl border bg-[var(--bg-page)]">
                {displayedDistortions.map((d) => {
                  const active = selectedDistortions.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleToggleDistortion(d.id)}
                      className={`flex w-full items-start gap-3 p-3 text-left transition-colors hover:opacity-90 ${
                        active ? 'bg-[var(--accent-soft)]/45' : ''
                      }`}
                    >
                      <DistortionIcon
                        distortionId={d.id}
                        size="md"
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {d.name}
                        </div>
                        <div className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                          {d.shortDescription}
                        </div>
                      </div>
                      <span
                        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-strong)] bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={2.8} />
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setShowAllDistortions((v) => !v)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {showAllDistortions
                  ? 'Sýna færri ▴'
                  : `Sýna allar ${COGNITIVE_DISTORTIONS.length} ▾`}
              </button>
            </div>

            {/* Single Balanced Thought Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="sheet-balanced-thought"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Raunhæfara sjónarhorn
              </label>
              <textarea
                id="sheet-balanced-thought"
                rows={3}
                value={balancedValue}
                onChange={(e) => handleBalancedThoughtChange(e.target.value)}
                placeholder="Hvernig gætirðu horft á þetta af meiri sanngirni og ró?"
                className="w-full rounded-2xl border bg-[var(--bg-page)] p-3 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {/* Before -> After Emotion Intensity Card (soft sage) */}
            {record.emotions.length > 0 && (
              <div className="space-y-3 rounded-2xl bg-[var(--accent-soft)] p-3.5">
                {record.emotions.map((em) => {
                  const display = resolveEmotionDisplay(em.emotionId);
                  const before = normalizeIntensityTo10(em.intensityBefore);
                  const after =
                    typeof em.intensityAfter === 'number'
                      ? normalizeIntensityTo10(em.intensityAfter)
                      : before;
                  return (
                    <div key={em.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--accent)]">
                          {display.label} eftir endurmat
                        </span>
                        <span className="font-bold tabular-nums text-[var(--accent)]">
                          {before} → {after} / 10
                        </span>
                      </div>
                      <IntensitySlider
                        min={1}
                        max={10}
                        step={1}
                        value={after}
                        ariaLabel={`${display.label} eftir endurmat`}
                        onChange={(next) =>
                          handleChangeIntensityAfter(em.id, next)
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={() => void handleCompleteReappraisal(false)}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <span>Ljúka endurmati</span>
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleCompleteReappraisal(true)}
                className="w-full py-2 text-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Sleppa endurmati
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Eyða skráningu?"
        description="Þessari hugsanaskráningu verður eytt varanlega."
        confirmLabel="Eyða"
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </>
  );
}
