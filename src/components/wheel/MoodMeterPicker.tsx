import { Plus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  makeCustomEmotionId,
  MOOD_METER_QUADRANTS,
  normalizeIntensityTo10,
  resolveEmotionDisplay,
  searchAllEmotions,
  type MoodQuadrantId,
} from '../../data/emotionWheel';

export interface SelectedEmotionItem {
  id: string;
  emotionId: string;
  intensity: number;
}

interface MoodMeterPickerProps {
  selected: SelectedEmotionItem[];
  onToggleEmotion: (emotionId: string) => void;
  onChangeIntensity: (itemId: string, intensity: number) => void;
  onRemoveEmotion: (itemId: string) => void;
  maxSelections?: number;
}

const FEATURED_WORDS: Record<MoodQuadrantId, string[]> = {
  rautt: [
    'Kvíði',
    'Óróleiki',
    'Streita',
    'Spenna',
    'Pirringur',
    'Áhyggjur',
    'Reiði',
    'Hræðsla',
  ],
  gult: [
    'Ánægja',
    'Gleði',
    'Orka',
    'Bjartsýni',
    'Von',
    'Stolt',
    'Hvatning',
    'Notalegheit',
  ],
  blatt: [
    'Þreyta',
    'Depurð',
    'Vonbrigði',
    'Einmanaleiki',
    'Sorg',
    'Áhugaleysi',
    'Örmögnun',
    'Svartsýni',
  ],
  graent: [
    'Ró',
    'Sátt',
    'Þakklæti',
    'Öryggi',
    'Slökun',
    'Hvíld',
    'Jafnvægi',
    'Vellíðan',
  ],
};

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function chipTextColor(hex: string): string {
  // Use dark ink on bright yellow chips for strong WCAG contrast
  return hex.toLowerCase() === '#f4c542' ? '#231f1b' : '#ffffff';
}

export function MoodMeterPicker({
  selected,
  onToggleEmotion,
  onChangeIntensity,
  onRemoveEmotion,
  maxSelections = 3,
}: MoodMeterPickerProps) {
  const [activeQuadId, setActiveQuadId] = useState<MoodQuadrantId>('graent');
  const [showAllWords, setShowAllWords] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limitHint, setLimitHint] = useState(false);

  const selectedIds = useMemo(
    () => new Set(selected.map((s) => s.emotionId)),
    [selected],
  );

  const activeQuad =
    MOOD_METER_QUADRANTS.find((q) => q.id === activeQuadId) ??
    MOOD_METER_QUADRANTS[3];

  const visibleWords = useMemo(() => {
    if (showAllWords) return activeQuad.words;
    const featuredSet = new Set(FEATURED_WORDS[activeQuad.id]);
    const featured = activeQuad.words.filter((w) => featuredSet.has(w.label));
    return featured.length > 0 ? featured : activeQuad.words.slice(0, 8);
  }, [activeQuad, showAllWords]);

  const searchResults = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return searchAllEmotions(trimmed).slice(0, 12);
  }, [query]);

  const handlePick = (emotionId: string) => {
    if (selectedIds.has(emotionId)) {
      setLimitHint(false);
      onToggleEmotion(emotionId);
      return;
    }
    if (selected.length >= maxSelections) {
      setLimitHint(true);
      return;
    }
    setLimitHint(false);
    onToggleEmotion(emotionId);
  };

  const handleAddCustom = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const customId = makeCustomEmotionId(trimmed);
    if (!selectedIds.has(customId) && selected.length >= maxSelections) {
      setLimitHint(true);
      return;
    }
    setLimitHint(false);
    onToggleEmotion(customId);
    setQuery('');
    setSearchOpen(false);
  };

  return (
    <div className="space-y-3.5">
      {/* 2x2 Quadrant Grid */}
      <div className="grid grid-cols-2 gap-2">
        {MOOD_METER_QUADRANTS.map((q) => {
          const isActive = q.id === activeQuadId;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => {
                setActiveQuadId(q.id);
                setShowAllWords(false);
              }}
              aria-pressed={isActive}
              className="rounded-2xl p-3 text-left transition-all"
              style={{
                backgroundColor: `${q.color}22`,
                border: isActive
                  ? `2px solid ${q.color}`
                  : '2px solid transparent',
              }}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: q.color }}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {capitalize(q.sub)}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {q.title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Word Chips in Selected Quadrant */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {visibleWords.map((w) => {
            const isSelected = selectedIds.has(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => handlePick(w.id)}
                aria-pressed={isSelected}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
                style={
                  isSelected
                    ? {
                        backgroundColor: w.color,
                        color: chipTextColor(w.color),
                      }
                    : {
                        backgroundColor: 'var(--bg-page)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border)',
                      }
                }
              >
                {w.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowAllWords((v) => !v)}
            className="font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
          >
            {showAllWords ? 'Sýna færri' : `Sýna öll ${activeQuad.words.length}`}
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{searchOpen ? 'Fela leit' : 'Leita / eigið orð'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Search & Custom Word Input */}
      {searchOpen && (
        <div className="space-y-2 rounded-2xl border bg-[var(--bg-page)] p-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                }
              }}
              placeholder="Leita eða skrifa eigið orð..."
              className="min-h-[38px] flex-1 rounded-xl border bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />
            {query.trim() && (
              <button
                type="button"
                onClick={handleAddCustom}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-text)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Bæta við
              </button>
            )}
          </div>
          {searchResults.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {searchResults.map((res) => {
                const isSelected = selectedIds.has(res.id);
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      handlePick(res.id);
                      if (!isSelected && selected.length < maxSelections) {
                        setQuery('');
                        setSearchOpen(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:opacity-85"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: res.ringColor }}
                      aria-hidden="true"
                    />
                    <span>{res.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {limitHint && (
        <p className="text-xs font-medium" style={{ color: 'var(--warning-text)' }}>
          Hámark {maxSelections} tilfinningar í einu — fjarlægðu eina til að velja aðra.
        </p>
      )}

      {/* Compact Intensity Sliders for Selected Emotions (1–3) */}
      {selected.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {selected.map((item) => {
            const display = resolveEmotionDisplay(item.emotionId);
            const intensity = normalizeIntensityTo10(item.intensity);
            return (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: display.ringColor }}
                      aria-hidden="true"
                    />
                    <span className="text-[var(--text-secondary)]">Styrkur:</span>
                    <strong className="font-semibold">{display.label}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-[var(--accent)]">
                      {intensity} / 10
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLimitHint(false);
                        onRemoveEmotion(item.id);
                      }}
                      aria-label={`Fjarlægja ${display.label}`}
                      className="rounded-full p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={intensity}
                  aria-label={`Styrkur fyrir ${display.label}`}
                  onChange={(e) =>
                    onChangeIntensity(item.id, Number(e.target.value))
                  }
                  className="hampa-slider w-full"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
