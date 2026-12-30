import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

interface IntensitySliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel: string;
  onChange: (value: number) => void;
  className?: string;
}

function blurActiveTextInput() {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement
  ) {
    active.blur();
  }
}

/**
 * Custom pointer-driven slider rendered as a non-input element (`role="slider"`).
 * Avoids mobile browsers opening or keeping the virtual keyboard open when
 * dragging intensity controls, and provides a comfortable 40px touch target.
 */
export function IntensitySlider({
  value,
  min = 1,
  max = 10,
  step = 1,
  ariaLabel,
  onChange,
  className = '',
}: IntensitySliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const lastValueRef = useRef(value);
  lastValueRef.current = value;

  const clamped = Math.min(max, Math.max(min, value));
  const percent = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const computeValueFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return lastValueRef.current;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return lastValueRef.current;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = min + ratio * (max - min);
    const snapped = Math.round((raw - min) / step) * step + min;
    return Math.min(max, Math.max(min, snapped));
  };

  const emitIfChanged = (next: number) => {
    if (next !== lastValueRef.current) {
      lastValueRef.current = next;
      onChange(next);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    blurActiveTextInput();
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic event lacks active pointer
    }
    emitIfChanged(computeValueFromClientX(e.clientX));
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    emitIfChanged(computeValueFromClientX(e.clientX));
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if pointer capture is already released
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      emitIfChanged(Math.max(min, clamped - step));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      emitIfChanged(Math.min(max, clamped + step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      emitIfChanged(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      emitIfChanged(max);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      className={`relative flex h-10 w-full cursor-pointer touch-none select-none items-center px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 rounded-full ${className}`}
    >
      <div
        ref={trackRef}
        className="relative h-1.5 w-full rounded-full bg-[var(--bg-subtle)]"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]"
          style={{ width: `${percent}%` }}
        />
        <div
          className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-[var(--bg-surface)] bg-[var(--accent)] shadow-[0_1px_5px_rgba(0,0,0,0.22)]"
          style={{ left: `${percent}%` }}
        />
      </div>
    </div>
  );
}
