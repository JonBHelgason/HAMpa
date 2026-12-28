import { ChevronLeft, ChevronRight, Smile } from 'lucide-react';
import { DiaryEditorCard } from '../components/diary/DiaryEditorCard';
import {
  formatIcelandicDate,
  shiftDateKey,
  toDateKey,
} from '../domain/dates';

interface DiaryPageProps {
  selectedDateKey: string;
  initialSection?: 'morning' | 'evening';
  onChangeDateKey: (dateKey: string) => void;
  onOpenSettings: () => void;
  onOpenQuickMood?: (dateKey: string) => void;
}

export function DiaryPage({
  selectedDateKey,
  initialSection,
  onChangeDateKey,
  onOpenSettings,
  onOpenQuickMood,
}: DiaryPageProps) {
  const todayKey = toDateKey();
  const isToday = selectedDateKey === todayKey;

  return (
    <div className="page-shell mx-auto max-w-2xl space-y-5 px-4 pt-5">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-editorial text-2xl font-normal text-[var(--text-primary)]">
            Dagbók
          </h1>
          <div className="flex items-center gap-2">
            {onOpenQuickMood && (
              <button
                type="button"
                onClick={() => onOpenQuickMood(selectedDateKey)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
              >
                <Smile className="h-3.5 w-3.5" />
                Skrá líðan
              </button>
            )}
            {!isToday && (
              <button
                type="button"
                onClick={() => onChangeDateKey(todayKey)}
                className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                Í dag
              </button>
            )}
          </div>
        </div>

        <div className="hampa-card flex items-center justify-between rounded-2xl p-1.5">
          <button
            type="button"
            onClick={() => onChangeDateKey(shiftDateKey(selectedDateKey, -1))}
            aria-label="Fyrri dagur"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {formatIcelandicDate(selectedDateKey)}
          </span>
          <button
            type="button"
            onClick={() => onChangeDateKey(shiftDateKey(selectedDateKey, 1))}
            aria-label="Næsti dagur"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </header>

      <DiaryEditorCard
        key={selectedDateKey}
        dateKey={selectedDateKey}
        initialSection={initialSection}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
}
