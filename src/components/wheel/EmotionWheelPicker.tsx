import { Check, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CORE_EMOTIONS,
  makeCustomEmotionId,
  MOOD_METER_QUADRANTS,
  normalizeIntensityTo10,
  resolveEmotionDisplay,
  searchAllEmotions,
  type CoreEmotionId,
  type MoodQuadrantId,
} from '../../data/emotionWheel';

export interface SelectedEmotionItem {
  id: string;
  emotionId: string;
  intensity: number;
}

interface EmotionWheelPickerProps {
  selected: SelectedEmotionItem[];
  onToggleEmotion: (emotionId: string) => void;
  onChangeIntensity: (itemId: string, intensity: number) => void;
  onRemoveEmotion: (itemId: string) => void;
  intensityLabel?: string;
}

type PickerMode = 'ring' | 'quad' | 'list';

interface StageItem {
  key: string;
  label: string;
  color: string;
  darkFill: string;
  kind: 'base' | 'mid' | 'outer';
  selected?: boolean;
  onClick: () => void;
}

function RadialEmotionStage({
  selectedSet,
  onToggleEmotion,
}: {
  selectedSet: Set<string>;
  onToggleEmotion: (emotionId: string) => void;
}) {
  const [coreId, setCoreId] = useState<CoreEmotionId | null>(null);
  const [middleId, setMiddleId] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [stageWidth, setStageWidth] = useState(340);
  const [positions, setPositions] = useState<Array<{ x: number; y: number }>>([]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) {
        setStageWidth(el.clientWidth);
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const stageData = useMemo<{
    hubText: string;
    hubColor?: string;
    hubAction?: () => void;
    items: StageItem[];
  }>(() => {
    if (!coreId) {
      return {
        hubText: 'Veldu hóp',
        items: CORE_EMOTIONS.map((c) => ({
          key: c.id,
          label: c.label,
          color: c.wheelFill,
          darkFill: c.darkFill,
          kind: 'base' as const,
          selected: selectedSet.has(c.id),
          onClick: () => {
            setCoreId(c.id);
            setMiddleId(null);
          },
        })),
      };
    }

    const core = CORE_EMOTIONS.find((c) => c.id === coreId);
    if (!core) {
      return { hubText: 'Veldu hóp', items: [] };
    }

    if (!middleId) {
      return {
        hubText: '‹ Til baka',
        hubColor: core.ringColor,
        hubAction: () => {
          setCoreId(null);
          setMiddleId(null);
        },
        items: [
          {
            key: core.id,
            label: core.label,
            color: core.wheelFill,
            darkFill: core.darkFill,
            kind: 'base' as const,
            selected: selectedSet.has(core.id),
            onClick: () => onToggleEmotion(core.id),
          },
          ...core.middle.map((m) => ({
            key: m.id,
            label: m.label,
            color: core.wheelFill,
            darkFill: core.darkFill,
            kind: 'mid' as const,
            selected: selectedSet.has(m.id),
            onClick: () => setMiddleId(m.id),
          })),
        ],
      };
    }

    const mid = core.middle.find((m) => m.id === middleId);
    if (!mid) {
      return {
        hubText: '‹ Til baka',
        hubColor: core.ringColor,
        hubAction: () => setMiddleId(null),
        items: [],
      };
    }

    return {
      hubText: `‹ ${core.label}`,
      hubColor: core.ringColor,
      hubAction: () => setMiddleId(null),
      items: [
        {
          key: mid.id,
          label: mid.label,
          color: core.wheelFill,
          darkFill: core.darkFill,
          kind: 'mid' as const,
          selected: selectedSet.has(mid.id),
          onClick: () => onToggleEmotion(mid.id),
        },
        ...mid.outer.map((o) => ({
          key: o.id,
          label: o.label,
          color: core.wheelFill,
          darkFill: core.darkFill,
          kind: 'outer' as const,
          selected: selectedSet.has(o.id),
          onClick: () => onToggleEmotion(o.id),
        })),
      ],
    };
  }, [coreId, middleId, selectedSet, onToggleEmotion]);

  const itemCount = stageData.items.length;
  const stageHeight = itemCount <= 7 ? 330 : 330 + (itemCount - 7) * 34;

  // Ported force-repulsion collision-avoidance layout from hugsanaskra/form.js
  useEffect(() => {
    const W = Math.max(280, stageWidth);
    const H = stageHeight;
    const n = itemCount;
    if (n === 0) {
      setPositions([]);
      return;
    }

    const pts = stageData.items.map((item, k) => {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
      const measuredW = nodeRefs.current[k]?.offsetWidth;
      const estW = measuredW && measuredW > 0 ? measuredW : Math.max(76, item.label.length * 8.5 + 24);
      return {
        w: estW,
        x: W / 2 + (W / 2 - 66) * Math.cos(a),
        y: H / 2 + (H / 2 - 38) * Math.sin(a),
      };
    });

    const hubBox = { x: W / 2, y: H / 2, w: 96 };
    for (let it = 0; it < 80; it++) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const dx = pts[j].x - pts[i].x;
          const dy = pts[j].y - pts[i].y;
          const ox = (pts[i].w + pts[j].w) / 2 + 8 - Math.abs(dx);
          const oy = 52 - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            if (oy <= ox) {
              const s = ((dy >= 0 ? 1 : -1) * oy) / 2;
              pts[i].y -= s;
              pts[j].y += s;
            } else {
              const s = ((dx >= 0 ? 1 : -1) * ox) / 2;
              pts[i].x -= s;
              pts[j].x += s;
            }
          }
        }
        const dx = pts[i].x - hubBox.x;
        const dy = pts[i].y - hubBox.y;
        const ox = (pts[i].w + hubBox.w) / 2 + 4 - Math.abs(dx);
        const oy = 62 - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          if (oy <= ox) {
            pts[i].y += (dy >= 0 ? 1 : -1) * oy;
          } else {
            pts[i].x += (dx >= 0 ? 1 : -1) * ox;
          }
        }
      }
      for (const p of pts) {
        p.x = Math.min(W - p.w / 2 - 4, Math.max(p.w / 2 + 4, p.x));
        p.y = Math.min(H - 26, Math.max(26, p.y));
      }
    }

    setPositions(pts.map((p) => ({ x: p.x, y: p.y })));
  }, [stageData.items, stageWidth, stageHeight, itemCount]);

  return (
    <div className="space-y-2">
      <div
        ref={stageRef}
        className="relative w-full overflow-hidden rounded-2xl border bg-[var(--bg-page)]"
        style={{ height: stageHeight }}
      >
        <svg
          width={stageWidth}
          height={stageHeight}
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
        >
          {positions.map((p, k) => (
            <line
              key={stageData.items[k]?.key ?? k}
              x1={stageWidth / 2}
              y1={stageHeight / 2}
              x2={p.x}
              y2={p.y}
              stroke="var(--border)"
              strokeWidth={1.5}
            />
          ))}
        </svg>

        {stageData.hubAction ? (
          <button
            type="button"
            onClick={stageData.hubAction}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] shadow-sm transition-transform active:scale-95"
            style={{
              left: stageWidth / 2,
              top: stageHeight / 2,
              borderColor: stageData.hubColor ?? 'var(--border)',
            }}
          >
            {stageData.hubText}
          </button>
        ) : (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] shadow-xs"
            style={{
              left: stageWidth / 2,
              top: stageHeight / 2,
            }}
          >
            {stageData.hubText}
          </div>
        )}

        {stageData.items.map((item, k) => {
          const pos = positions[k] ?? { x: stageWidth / 2, y: stageHeight / 2 };
          return (
            <button
              key={item.key}
              ref={(el) => {
                nodeRefs.current[k] = el;
              }}
              type="button"
              onClick={item.onClick}
              className={`absolute z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full border-2 px-3 py-1.5 text-xs font-semibold text-[#1f1c18] shadow-xs transition-[left,top,transform,box-shadow] duration-200 active:scale-95 ${
                item.kind === 'base' ? 'text-[13px] font-bold' : ''
              } ${
                item.selected
                  ? 'border-[var(--text-primary)] ring-2 ring-[var(--accent)]/40'
                  : 'border-black/15 hover:border-black/35'
              }`}
              style={{
                left: pos.x,
                top: pos.y,
                backgroundColor: item.color,
              }}
            >
              {item.selected && <Check className="h-3 w-3 stroke-[3]" />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      <p className="text-center text-[11px] text-[var(--text-secondary)]">
        {!coreId
          ? 'Pikkaðu á grunntilfinningu til að skoða næsta hring.'
          : !middleId
            ? 'Pikkaðu á undirflokk eða veldu grunntilfinninguna beint.'
            : 'Veldu orð til að bæta við (hægt að velja fleiri en eitt).'}
      </p>
    </div>
  );
}

export function EmotionWheelPicker({
  selected,
  onToggleEmotion,
  onChangeIntensity,
  onRemoveEmotion,
  intensityLabel = 'Styrkur',
}: EmotionWheelPickerProps) {
  const [mode, setMode] = useState<PickerMode>('ring');
  const [query, setQuery] = useState('');
  const [openQuad, setOpenQuad] = useState<MoodQuadrantId | null>(null);
  const [customWord, setCustomWord] = useState('');

  const selectedSet = useMemo(
    () => new Set(selected.map((s) => s.emotionId)),
    [selected],
  );

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchAllEmotions(query);
  }, [query]);

  const handleAddCustom = () => {
    const trimmed = customWord.trim();
    if (!trimmed) return;
    const id = makeCustomEmotionId(trimmed);
    if (!selectedSet.has(id)) {
      onToggleEmotion(id);
    }
    setCustomWord('');
  };

  return (
    <div className="space-y-4">
      {/* Mode switcher */}
      <div className="flex rounded-xl border bg-[var(--bg-subtle)] p-1">
        {(
          [
            { id: 'ring', label: 'Hringur' },
            { id: 'quad', label: 'Skap-mælir' },
            { id: 'list', label: 'Allt' },
          ] as Array<{ id: PickerMode; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
              mode === tab.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Accent-insensitive search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Leita að tilfinningu (t.d. kvidi, roi, slen)..."
          className="w-full rounded-xl border bg-[var(--bg-surface)] py-2.5 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Hreinsa leit"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Search results OR active picker mode */}
      {query.trim() ? (
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-2">
          {searchResults.length === 0 ? (
            <div className="space-y-2 p-3 text-center">
              <p className="text-sm text-[var(--text-secondary)]">
                Engin tilfinning fannst fyrir „{query}“.
              </p>
              <button
                type="button"
                onClick={() => {
                  const id = makeCustomEmotionId(query.trim());
                  if (!selectedSet.has(id)) onToggleEmotion(id);
                  setQuery('');
                }}
                className="inline-flex items-center gap-1 rounded-full border bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5" /> Bæta við „{query.trim()}“
              </button>
            </div>
          ) : (
            searchResults.map((node) => {
              const isSelected = selectedSet.has(node.id);
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onToggleEmotion(node.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-soft)]'
                      : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: node.ringColor }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {node.label}
                      </div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        {node.pathLabels.join(' › ')}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">
                    {isSelected ? 'Valin ✓' : 'Velja'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : mode === 'ring' ? (
        <RadialEmotionStage
          selectedSet={selectedSet}
          onToggleEmotion={onToggleEmotion}
        />
      ) : mode === 'quad' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            {MOOD_METER_QUADRANTS.map((q) => {
              const active = openQuad === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setOpenQuad(active ? null : q.id)}
                  className={`rounded-2xl border-2 px-3 py-4 text-left text-[#1f1c18] transition-all active:scale-[0.98] ${
                    active
                      ? 'border-[var(--text-primary)] shadow-sm'
                      : 'border-transparent opacity-90 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: q.color }}
                >
                  <div className="text-sm font-bold">{q.title}</div>
                  <div className="text-xs opacity-85">{q.sub}</div>
                </button>
              );
            })}
          </div>
          {openQuad ? (
            <div className="flex flex-wrap gap-1.5 rounded-2xl border bg-[var(--bg-surface)] p-3">
              {MOOD_METER_QUADRANTS.find((q) => q.id === openQuad)?.words.map(
                (word) => {
                  const isSelected = selectedSet.has(word.id);
                  return (
                    <button
                      key={word.id}
                      type="button"
                      onClick={() => onToggleEmotion(word.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'border-[var(--text-primary)] text-[#1f1c18]'
                          : 'border-[var(--border)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                      style={
                        isSelected ? { backgroundColor: word.wheelFill } : undefined
                      }
                    >
                      {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      {word.label}
                    </button>
                  );
                },
              )}
            </div>
          ) : (
            <p className="text-center text-xs text-[var(--text-secondary)]">
              Veldu einn af fjórum reitum hér að ofan til að sjá tilfinningaorð.
            </p>
          )}
        </div>
      ) : (
        <div className="max-h-80 space-y-3 overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-3">
          {CORE_EMOTIONS.map((core) => (
            <div key={core.id} className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: core.ringColor }}
                />
                {core.label}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: core.id, label: core.label },
                  ...core.middle.flatMap((m) => [
                    { id: m.id, label: m.label },
                    ...m.outer.map((o) => ({ id: o.id, label: o.label })),
                  ]),
                ].map((item) => {
                  const isSelected = selectedSet.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleEmotion(item.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        isSelected
                          ? 'border-[var(--text-primary)] font-semibold text-[#1f1c18]'
                          : 'bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                      style={
                        isSelected ? { backgroundColor: core.wheelFill } : undefined
                      }
                    >
                      {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Custom free-text word input */}
      <div className="flex gap-2">
        <input
          type="text"
          value={customWord}
          onChange={(e) => setCustomWord(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCustom();
            }
          }}
          placeholder="Eigið orð (t.d. „tómleiki“)..."
          className="flex-1 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAddCustom}
          disabled={!customWord.trim()}
          className="inline-flex items-center gap-1 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Bæta við
        </button>
      </div>

      {/* Selected emotions with 1-10 sliders */}
      {selected.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Valdar tilfinningar ({selected.length}) — kvarði 1–10
          </div>
          {selected.map((item) => {
            const display = resolveEmotionDisplay(item.emotionId);
            const value = normalizeIntensityTo10(item.intensity);
            return (
              <div
                key={item.id}
                className="rounded-2xl border bg-[var(--bg-surface)] p-3.5"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: display.ringColor }}
                    />
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {display.label}
                    </span>
                    <span className="hidden truncate text-xs text-[var(--text-secondary)] sm:inline">
                      ({display.groupLabel})
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {value}/10
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveEmotion(item.id)}
                      aria-label={`Fjarlægja ${display.label}`}
                      className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-12 text-xs text-[var(--text-secondary)]">
                    {intensityLabel}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={value}
                    onChange={(e) =>
                      onChangeIntensity(item.id, Number(e.target.value))
                    }
                    className="hampa-slider flex-1"
                    aria-label={`${intensityLabel} fyrir ${display.label}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
