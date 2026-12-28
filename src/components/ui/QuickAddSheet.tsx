import { BookHeart, Check, PenLine, Smile } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db, getDefaultHealthCache, useAppSettings } from '../../db/db';
import {
  isGitHubSyncConfigured,
  pushStoryMarkdown,
} from '../../db/githubSync';
import { formatIcelandicDate, formatTimeOfDay, toDateKey } from '../../domain/dates';
import { appendMemoryToStory } from '../../domain/habits';
import { BottomSheet } from './BottomSheet';

interface QuickAddSheetProps {
  open: boolean;
  initialMode?: 'menu' | 'memory';
  onClose: () => void;
  onNewQuickMood: () => void;
  onNewThoughtRecord: () => void;
  onMemorySaved?: (message: string) => void;
}

export function QuickAddSheet({
  open,
  initialMode = 'menu',
  onClose,
  onNewQuickMood,
  onNewThoughtRecord,
  onMemorySaved,
}: QuickAddSheetProps) {
  const settings = useAppSettings();
  const [mode, setMode] = useState<'menu' | 'memory'>(initialMode);
  const [memoryDateKey, setMemoryDateKey] = useState(() => toDateKey());
  const [memoryText, setMemoryText] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setMemoryDateKey(toDateKey());
      setMemoryText('');
      setErrorMsg(null);
    }
  }, [open, initialMode]);

  const handleSaveMemory = async () => {
    const trimmed = memoryText.trim();
    if (!trimmed) {
      setErrorMsg('Skrifaðu stutta minningu áður en þú vistar.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const cache = (await db.healthCache.get('main')) ?? getDefaultHealthCache();
      const timeLabel = formatTimeOfDay(new Date().toISOString());
      const nextMarkdown = appendMemoryToStory(
        cache.storyMarkdown,
        trimmed,
        memoryDateKey,
        timeLabel,
      );

      let synced = false;
      if (isGitHubSyncConfigured(settings) && navigator.onLine !== false) {
        try {
          await pushStoryMarkdown(nextMarkdown, cache.storySha, db);
          synced = true;
        } catch {
          // Fall back gracefully to local cache so the user never loses a memory
          synced = false;
        }
      }

      if (!synced) {
        await db.healthCache.put({
          ...cache,
          id: 'main',
          updatedAt: new Date().toISOString(),
          storyMarkdown: nextMarkdown,
        });
      }

      const msg = synced
        ? 'Minning vistuð í Sögu mína og á GitHub.'
        : 'Minning vistuð staðbundið í Sögu mína.';
      onMemorySaved?.(msg);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gat ekki vistað minningu.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={mode === 'menu' ? 'Ný skráning' : 'Minning'}
      subtitle={mode === 'memory' ? 'Bætist í Sögu mína' : undefined}
    >
      {mode === 'menu' ? (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onNewQuickMood();
            }}
            className="flex w-full items-center gap-3.5 rounded-2xl border bg-[var(--bg-page)] p-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
              <Smile className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Skrá líðan
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Fljótlegt tilfinningaval (15 sek.)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNewThoughtRecord();
            }}
            className="flex w-full items-center gap-3.5 rounded-2xl border bg-[var(--bg-page)] p-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--warning-bg)',
                color: 'var(--warning-text)',
              }}
            >
              <PenLine className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Ný hugsanaskráning
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Skráðu aðstæður og endurmettu síðar
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode('memory')}
            className="flex w-full items-center gap-3.5 rounded-2xl border bg-[var(--bg-page)] p-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <BookHeart className="h-5 w-5 text-[var(--accent)]" />
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Minning
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Stutt stund eða athugasemd í Sögu mína
              </div>
            </div>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-2">
              <span>{formatIcelandicDate(memoryDateKey)}</span>
              <input
                type="date"
                value={memoryDateKey}
                onChange={(e) => setMemoryDateKey(e.target.value)}
                aria-label="Dagsetning minningar"
                className="rounded-lg border bg-[var(--bg-page)] px-2 py-1 text-xs text-[var(--text-primary)]"
              />
            </label>
            {initialMode === 'menu' && (
              <button
                type="button"
                onClick={() => setMode('menu')}
                className="font-medium text-[var(--accent)] hover:underline"
              >
                Til baka
              </button>
            )}
          </div>

          <textarea
            rows={4}
            autoFocus
            value={memoryText}
            onChange={(e) => {
              setMemoryText(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Eitthvað sem þú vilt muna eða varðveita í sögunni þinni..."
            className="w-full rounded-2xl border bg-[var(--bg-page)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          />

          {errorMsg && (
            <p className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            onClick={() => void handleSaveMemory()}
            disabled={saving}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>{saving ? 'Vista...' : 'Vista í Sögu mína'}</span>
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
