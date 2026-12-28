import { ArrowLeft, ArrowRightCircle, Check, ChevronDown, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmotionWheelPicker } from '../components/wheel/EmotionWheelPicker';
import { normalizeIntensityTo10 } from '../data/emotionWheel';
import { db, makeTombstoneId, recordDeletion } from '../db/db';
import { scheduleAutoSync } from '../db/githubSync';
import type { QuickMoodEntry, ThoughtRecord } from '../db/schema';
import {
  formatShortIcelandicDate,
  formatTimeOfDay,
  toDateKey,
  toLocalDatetimeValue,
} from '../domain/dates';
import { createEmptyThoughtRecord, createId } from '../domain/thoughtRecord';

interface QuickMoodPageProps {
  entryId: string | null;
  initialDateKey?: string;
  onBack: () => void;
  onConvertToThoughtRecord?: (newRecordId: string) => void;
}

export function QuickMoodPage({
  entryId,
  initialDateKey,
  onBack,
  onConvertToThoughtRecord,
}: QuickMoodPageProps) {
  const [loaded, setLoaded] = useState(entryId === null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [entry, setEntry] = useState<QuickMoodEntry>(() => {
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
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!entryId) return;
    let active = true;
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
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [entryId]);

  const handleToggleEmotion = (emotionId: string) => {
    setErrorMsg(null);
    setEntry((prev) => {
      const exists = prev.emotions.find((e) => e.emotionId === emotionId);
      const emotions = exists
        ? prev.emotions.filter((e) => e.emotionId !== emotionId)
        : [...prev.emotions, { id: createId(), emotionId, intensity: 5 }];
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
      setErrorMsg('Veldu að minnsta kosti eina tilfinningu áður en þú vistar.');
      return;
    }
    const updated: QuickMoodEntry = {
      ...entry,
      updatedAt: new Date().toISOString(),
    };
    await db.quickMoods.put(updated);
    scheduleAutoSync(db);
    onBack();
  };

  const handleConvertToFullRecord = async () => {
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
    if (onConvertToThoughtRecord) {
      onConvertToThoughtRecord(converted.id);
    } else {
      onBack();
    }
  };

  const handleDelete = async () => {
    if (entryId) {
      await recordDeletion('quickMoods', entryId, db);
      scheduleAutoSync(db);
    }
    onBack();
  };

  if (!loaded) {
    return (
      <div className="page-shell mx-auto max-w-2xl px-4 pt-6 text-sm text-[var(--text-secondary)]">
        Hleð líðanarskráningu...
      </div>
    );
  }

  const timestampLabel = `${
    entry.dateKey === toDateKey() ? 'Í dag' : formatShortIcelandicDate(entry.dateKey)
  } · ${formatTimeOfDay(entry.createdAt)}`;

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
          <h1 className="font-editorial text-lg font-normal text-[var(--text-primary)]">
            Skrá líðan
          </h1>
          <button
            type="button"
            onClick={() => setShowDatePicker((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
          >
            <span>{timestampLabel}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showDatePicker ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {entryId ? (
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            aria-label="Eyða líðan"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : (
          <div className="w-[42px]" />
        )}
      </header>

      {showDatePicker && (
        <div className="hampa-card space-y-1.5 rounded-2xl p-4">
          <label
            htmlFor="quick-mood-datetime"
            className="block text-xs font-semibold text-[var(--text-secondary)]"
          >
            Dagsetning og tími
          </label>
          <input
            id="quick-mood-datetime"
            type="datetime-local"
            value={toLocalDatetimeValue(entry.createdAt)}
            onChange={(e) => handleDateTimeChange(e.target.value)}
            className="w-full rounded-xl border bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
        </div>
      )}

      <EmotionWheelPicker
        selected={entry.emotions}
        onToggleEmotion={handleToggleEmotion}
        onRemoveEmotion={handleRemoveEmotion}
        onChangeIntensity={handleChangeIntensity}
      />

      <div className="hampa-card space-y-1.5 rounded-[24px] p-5">
        <label
          htmlFor="quick-mood-note"
          className="block text-xs font-semibold text-[var(--text-secondary)]"
        >
          Stutt athugasemd (valfrjálst)
        </label>
        <textarea
          id="quick-mood-note"
          rows={3}
          value={entry.note}
          onChange={(e) =>
            setEntry((prev) => ({
              ...prev,
              note: e.target.value,
              updatedAt: new Date().toISOString(),
            }))
          }
          placeholder="T.d. hvað var í gangi rétt áður..."
          className="privacy-text w-full rounded-2xl border bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      {errorMsg && (
        <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-sm font-medium text-[var(--danger)]">
          {errorMsg}
        </p>
      )}

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleSave}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-text)] shadow-sm hover:bg-[var(--accent-hover)]"
        >
          <Check className="h-5 w-5" />
          <span>Vista líðan</span>
        </button>

        {entryId && onConvertToThoughtRecord && (
          <button
            type="button"
            onClick={handleConvertToFullRecord}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <ArrowRightCircle className="h-4 w-4" />
            <span>Gera að fullri skráningu</span>
          </button>
        )}
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Eyða líðanarskráningu?"
        description="Ertu viss um að þú viljir eyða þessari skráningu?"
        confirmLabel="Eyða"
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
