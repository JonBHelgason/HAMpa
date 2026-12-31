import { ArrowRightCircle, ChevronDown, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { normalizeIntensityTo10 } from '../../data/emotionWheel';
import { db, makeTombstoneId, recordDeletion, useAppSettings } from '../../db/db';
import { scheduleAutoSync } from '../../db/githubSync';
import type { QuickMoodEntry, ThoughtRecord } from '../../db/schema';
import {
  formatShortIcelandicDate,
  formatTimeOfDay,
  toDateKey,
  toLocalDatetimeValue,
} from '../../domain/dates';
import { createEmptyThoughtRecord, createId } from '../../domain/thoughtRecord';
import { fetchCurrentWeather } from '../../domain/weather';
import { BottomSheet } from '../ui/BottomSheet';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { WeatherBadge } from '../ui/WeatherBadge';
import { MoodMeterPicker } from '../wheel/MoodMeterPicker';

interface QuickMoodSheetProps {
  open: boolean;
  entryId: string | null;
  initialDateKey?: string;
  onClose: () => void;
  onSaved?: (msg: string) => void;
  onConvertToThought?: (newRecordId: string) => void;
}

function makeInitialEntry(initialDateKey?: string): QuickMoodEntry {
  const now = new Date();
  const dk = initialDateKey ?? toDateKey(now);
  const createdDate =
    initialDateKey && initialDateKey !== toDateKey(now)
      ? new Date(`${initialDateKey}T12:00:00`)
      : now;
  const iso = createdDate.toISOString();
  return {
    id: createId(),
    dateKey: dk,
    createdAt: iso,
    updatedAt: now.toISOString(),
    emotions: [],
    note: '',
  };
}

export function QuickMoodSheet({
  open,
  entryId,
  initialDateKey,
  onClose,
  onSaved,
  onConvertToThought,
}: QuickMoodSheetProps) {
  const settings = useAppSettings();
  const autoWeather = settings.autoWeather !== false;
  const [loaded, setLoaded] = useState(false);
  const [entry, setEntry] = useState<QuickMoodEntry>(() =>
    makeInitialEntry(initialDateKey),
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setShowDatePicker(false);
    setErrorMsg(null);
    let active = true;
    if (!entryId) {
      const fresh = makeInitialEntry(initialDateKey);
      setEntry(fresh);
      setLoaded(true);
      if (autoWeather && fresh.dateKey === toDateKey()) {
        fetchCurrentWeather().then((weather) => {
          if (!active || !weather) return;
          setEntry((prev) => (prev.weather ? prev : { ...prev, weather }));
        });
      }
      return () => {
        active = false;
      };
    }
    setLoaded(false);
    db.quickMoods.get(entryId).then((existing) => {
      if (!active) return;
      if (existing) {
        setEntry({
          ...existing,
          emotions: existing.emotions.map((em) => ({
            ...em,
            intensity: normalizeIntensityTo10(em.intensity),
          })),
        });
      } else {
        setEntry(makeInitialEntry(initialDateKey));
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [open, entryId, initialDateKey, autoWeather]);

  const handleToggleEmotion = (emotionId: string) => {
    setErrorMsg(null);
    setEntry((prev) => {
      const exists = prev.emotions.find((e) => e.emotionId === emotionId);
      const emotions = exists
        ? prev.emotions.filter((e) => e.emotionId !== emotionId)
        : [...prev.emotions, { id: createId(), emotionId, intensity: 6 }];
      return { ...prev, emotions, updatedAt: new Date().toISOString() };
    });
  };

  const handleRemoveEmotion = (id: string) => {
    setEntry((prev) => ({
      ...prev,
      emotions: prev.emotions.filter((e) => e.id !== id),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleChangeIntensity = (id: string, intensity: number) => {
    setEntry((prev) => ({
      ...prev,
      emotions: prev.emotions.map((e) =>
        e.id === id ? { ...e, intensity: normalizeIntensityTo10(intensity) } : e,
      ),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleDateTimeChange = (value: string) => {
    if (!value) return;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return;
    setEntry((prev) => ({
      ...prev,
      dateKey: value.slice(0, 10),
      createdAt: d.toISOString(),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleSave = async () => {
    if (entry.emotions.length === 0) {
      setErrorMsg('Veldu að minnsta kosti eina tilfinningu.');
      return;
    }
    await db.quickMoods.put({
      ...entry,
      updatedAt: new Date().toISOString(),
    });
    scheduleAutoSync(db);
    onSaved?.('Líðan vistuð ✓');
    onClose();
  };

  const handleConvertToThought = async () => {
    if (entry.emotions.length === 0) {
      setErrorMsg('Veldu að minnsta kosti eina tilfinningu áður en þú breytir.');
      return;
    }
    const nowIso = new Date().toISOString();
    const base = createEmptyThoughtRecord(new Date(entry.createdAt));
    const converted: ThoughtRecord = {
      ...base,
      dateKey: entry.dateKey,
      createdAt: entry.createdAt,
      updatedAt: nowIso,
      status: 'draft',
      ...(entry.weather ? { weather: entry.weather } : {}),
      situation: {
        description: entry.note.trim(),
        tags: [],
      },
      emotions: entry.emotions.map((em) => ({
        id: em.id,
        emotionId: em.emotionId,
        intensityBefore: normalizeIntensityTo10(em.intensity),
      })),
    };
    await db.transaction(
      'rw',
      db.thoughtRecords,
      db.quickMoods,
      db.tombstones,
      async () => {
        await db.thoughtRecords.put(converted);
        if (entryId) {
          await db.quickMoods.delete(entryId);
          await db.tombstones.put({
            id: makeTombstoneId('quickMoods', entryId),
            kind: 'quickMoods',
            entityId: entryId,
            deletedAt: nowIso,
          });
        }
      },
    );
    scheduleAutoSync(db);
    onClose();
    onConvertToThought?.(converted.id);
  };

  const handleDelete = async () => {
    if (entryId) {
      await recordDeletion('quickMoods', entryId, db);
      scheduleAutoSync(db);
      onSaved?.('Líðan eytt');
    }
    setShowDeleteConfirm(false);
    onClose();
  };

  const timestampLabel = `${
    entry.dateKey === toDateKey() ? 'Í dag' : formatShortIcelandicDate(entry.dateKey)
  } · ${formatTimeOfDay(entry.createdAt)}`;

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Hvernig líður þér?"
      >
        {!loaded ? (
          <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
            Hleð...
          </p>
        ) : (
          <div className="space-y-4">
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
                {entry.weather && (
                  <WeatherBadge
                    weather={entry.weather}
                    variant="pill"
                    onRemove={() =>
                      setEntry((prev) => ({
                        ...prev,
                        weather: undefined,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                  />
                )}
              </div>
              {entryId && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  aria-label="Eyða líðan"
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
                value={toLocalDatetimeValue(entry.createdAt)}
                onChange={(e) => handleDateTimeChange(e.target.value)}
                aria-label="Dagsetning og tími"
                className="w-full rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            )}

            <MoodMeterPicker
              selected={entry.emotions}
              onToggleEmotion={handleToggleEmotion}
              onRemoveEmotion={handleRemoveEmotion}
              onChangeIntensity={handleChangeIntensity}
              maxSelections={3}
            />

            <input
              type="text"
              value={entry.note}
              onChange={(e) =>
                setEntry((prev) => ({
                  ...prev,
                  note: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              placeholder="Stutt athugasemd (valfrjálst)..."
              className="w-full rounded-2xl border bg-[var(--bg-page)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />

            {errorMsg && (
              <p className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
                {errorMsg}
              </p>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSave()}
                className="min-h-[46px] w-full rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Vista líðan
              </button>

              {entryId && onConvertToThought && (
                <button
                  type="button"
                  onClick={() => void handleConvertToThought()}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                >
                  <ArrowRightCircle className="h-4 w-4" />
                  <span>Breyta í hugsanaskráningu</span>
                </button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Eyða líðanarskráningu?"
        description="Ertu viss um að þú viljir eyða þessari skráningu?"
        confirmLabel="Eyða"
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </>
  );
}
