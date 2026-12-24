import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getDistortionById } from '../data/distortions';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../data/emotionWheel';
import { GUIDING_PROMPTS } from '../data/prompts';
import { db } from '../db/db';
import { scheduleAutoSync } from '../db/githubSync';
import { formatIcelandicDate, formatTimeOfDay } from '../domain/dates';

interface ThoughtRecordDetailPageProps {
  recordId: string;
  onBack: () => void;
  onEdit: (id: string, initialColumn?: 1 | 2 | 3 | 4) => void;
}

export function ThoughtRecordDetailPage({
  recordId,
  onBack,
  onEdit,
}: ThoughtRecordDetailPageProps) {
  const record = useLiveQuery(
    () => db.thoughtRecords.get(recordId),
    [recordId],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!record) {
    return (
      <div className="page-shell mx-auto max-w-2xl space-y-4 px-4 pt-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent)]"
        >
          <ChevronLeft className="h-4 w-4" /> Til baka
        </button>
        <p className="text-sm text-[var(--text-secondary)]">Skráning fannst ekki.</p>
      </div>
    );
  }

  const tg = record.situation.tagGroups;
  const tagLines: Array<{ label: string; items: string[] }> = [];
  if (tg) {
    if (tg.tema.length) tagLines.push({ label: 'Þema', items: tg.tema });
    if (tg.folk.length) tagLines.push({ label: 'Fólk', items: tg.folk });
    if (tg.stadur.length) tagLines.push({ label: 'Staður', items: tg.stadur });
  } else if (record.situation.tags.length > 0) {
    tagLines.push({ label: 'Merki', items: record.situation.tags });
  }

  const handleDelete = async () => {
    await db.thoughtRecords.delete(record.id);
    scheduleAutoSync(db);
    onBack();
  };

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-1 rounded-xl border bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ChevronLeft className="h-4 w-4" /> Til baka
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(record.id, record.status === 'incomplete' ? 4 : 1)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-text)]"
          >
            <Pencil className="h-3.5 w-3.5" />
            {record.status === 'incomplete' ? 'Halda áfram' : 'Breyta'}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            aria-label="Eyða skráningu"
            className="flex h-10 w-10 items-center justify-center rounded-xl border bg-[var(--bg-surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Date & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          {formatIcelandicDate(record.dateKey)} · kl. {formatTimeOfDay(record.createdAt)}
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            record.status === 'completed'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'bg-[var(--warning-bg)] text-[var(--warning-text)]'
          }`}
        >
          {record.status === 'completed'
            ? 'Lokið'
            : record.status === 'incomplete'
              ? 'Ókláruð'
              : 'Drög'}
        </span>
      </div>

      {/* Situation */}
      <section className="space-y-2.5 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          1 · Aðstæður
        </div>
        {record.situation.title?.trim() && (
          <h1 className="text-lg font-bold text-[var(--text-primary)]">
            {record.situation.title}
          </h1>
        )}
        {record.situation.description.trim() && (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
            {record.situation.description}
          </p>
        )}
        {tagLines.length > 0 && (
          <div className="space-y-1 border-t pt-2.5 text-xs text-[var(--text-secondary)]">
            {tagLines.map((row) => (
              <div key={row.label} className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[var(--text-primary)]">
                  {row.label}:
                </span>
                <span>{row.items.join(' · ')}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Emotions */}
      <section className="space-y-2.5 rounded-2xl border bg-[var(--bg-surface)] p-4">
        <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          2 · Tilfinningar (1–10)
        </div>
        {record.emotions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">Engar tilfinningar skráðar.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {record.emotions.map((em) => {
              const display = resolveEmotionDisplay(em.emotionId);
              const before = normalizeIntensityTo10(em.intensityBefore);
              const after =
                typeof em.intensityAfter === 'number'
                  ? normalizeIntensityTo10(em.intensityAfter)
                  : undefined;
              return (
                <span
                  key={em.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1 text-xs font-semibold text-[#1f1c18]"
                  style={{ backgroundColor: display.wheelFill }}
                >
                  <span>{display.label}</span>
                  <span className="tabular-nums opacity-80">
                    {after !== undefined ? `${before} → ${after}` : `${before}`}
                  </span>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Thoughts & Reappraisal */}
      <section className="space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          3 & 4 · Hugsanir og endurmat
        </div>
        {record.thoughtGroups.length === 0 ? (
          <p className="rounded-2xl border bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
            Engar hugsanir skráðar enn.
          </p>
        ) : (
          record.thoughtGroups.map((group, idx) => {
            const groupThoughts = record.thoughts.filter(
              (t) => t.groupId === group.id && t.text.trim(),
            );
            if (groupThoughts.length === 0) return null;
            const hasAfter = typeof group.beliefAfter === 'number';
            const efaText =
              group.promptAnswers.efa?.trim() || group.promptAnswers.rok?.trim();
            const ljosText =
              group.promptAnswers.ljos?.trim() || group.balancedThought.trim();

            return (
              <div
                key={group.id}
                className="space-y-3 rounded-2xl border bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Hugsun {idx + 1}
                    {groupThoughts.length > 1 ? ` (${groupThoughts.length} tengdar)` : ''}
                  </span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                    Trú: {group.beliefBefore}%{hasAfter ? ` → ${group.beliefAfter}%` : ''}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {groupThoughts.map((t) => {
                    const linked = t.linkedEmotionId
                      ? record.emotions.find((e) => e.id === t.linkedEmotionId)
                      : undefined;
                    const linkedDisplay = linked
                      ? resolveEmotionDisplay(linked.emotionId)
                      : undefined;
                    return (
                      <div key={t.id} className="space-y-1">
                        <p className="text-sm font-medium italic text-[var(--text-primary)]">
                          „{t.text}“
                        </p>
                        {linkedDisplay && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-[#1f1c18]"
                            style={{ backgroundColor: linkedDisplay.wheelFill }}
                          >
                            {linkedDisplay.label}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {group.distortionIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {group.distortionIds.map((id) => (
                      <span
                        key={id}
                        className="rounded-full border bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        {getDistortionById(id)?.name ?? id}
                      </span>
                    ))}
                  </div>
                )}

                {efaText && (
                  <div className="rounded-xl bg-[var(--bg-page)] p-3">
                    <div className="mb-1 text-[11px] font-bold text-[var(--text-secondary)]">
                      {GUIDING_PROMPTS[0]?.question ?? 'Efi'}
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-[var(--text-primary)]">
                      {efaText}
                    </p>
                  </div>
                )}

                {ljosText && (
                  <div className="rounded-xl bg-[var(--accent-soft)] p-3">
                    <div className="mb-1 text-[11px] font-bold text-[var(--accent)]">
                      {GUIDING_PROMPTS[1]?.question ?? 'Annað ljós'}
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-[var(--text-primary)]">
                      {ljosText}
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Eyða skráningu?"
        description="Þessari hugsanaskráningu verður eytt varanlega."
        confirmLabel="Eyða"
        cancelLabel="Hætta við"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
