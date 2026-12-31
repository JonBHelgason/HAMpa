import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DistortionIcon } from '../components/ui/DistortionIcon';
import {
  EmotionPills,
  ThoughtStatusBadge,
} from '../components/ui/EntryBadges';
import { WeatherBadge } from '../components/ui/WeatherBadge';
import { getDistortionById } from '../data/distortions';
import { resolveEmotionDisplay } from '../data/emotionWheel';
import { GUIDING_PROMPTS } from '../data/prompts';
import { db, recordDeletion } from '../db/db';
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
    await recordDeletion('thoughtRecords', record.id, db);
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

      {/* Date, Weather & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            {formatIcelandicDate(record.dateKey)} · kl. {formatTimeOfDay(record.createdAt)}
          </div>
          {record.weather && (
            <WeatherBadge weather={record.weather} variant="detailed" />
          )}
        </div>
        <ThoughtStatusBadge record={record} />
      </div>

      {/* Situation */}
      <section className="hampa-card space-y-2.5 rounded-[24px] p-5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          1 · Aðstæður
        </div>
        {record.situation.title?.trim() && (
          <h1 className="font-editorial privacy-text text-xl font-normal text-[var(--text-primary)]">
            {record.situation.title}
          </h1>
        )}
        {record.situation.description.trim() &&
          record.situation.description.trim() !==
            record.situation.title?.trim() && (
            <p className="privacy-text whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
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
      <section className="hampa-card space-y-2.5 rounded-[24px] p-5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          2 · Tilfinningar (1–10)
        </div>
        {record.emotions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">Engar tilfinningar skráðar.</p>
        ) : (
          <EmotionPills
            emotions={record.emotions.map((em) => ({
              id: em.id,
              emotionId: em.emotionId,
              intensity: em.intensityBefore,
              intensityAfter: em.intensityAfter,
            }))}
            showAfter
          />
        )}
      </section>

      {/* Thoughts & Reappraisal */}
      <section className="space-y-3">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          3 & 4 · Hugsanir og endurmat
        </div>
        {record.thoughtGroups.length === 0 ? (
          <p className="hampa-card rounded-[24px] p-5 text-xs text-[var(--text-secondary)]">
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
                className="hampa-card space-y-3 rounded-[24px] p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Hugsun {idx + 1}
                    {groupThoughts.length > 1 ? ` (${groupThoughts.length} tengdar)` : ''}
                  </span>
                  {hasAfter && (
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                      Trú: {group.beliefBefore}% → {group.beliefAfter}%
                    </span>
                  )}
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
                        className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-page)] py-0.5 pl-1 pr-2.5 text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        <DistortionIcon distortionId={id} size="xs" />
                        <span>{getDistortionById(id)?.name ?? id}</span>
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
