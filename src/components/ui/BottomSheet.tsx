import { useEffect, type ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Gluggi'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet bottom-nav-safe max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 pt-3 shadow-2xl sm:rounded-[28px] sm:pb-6">
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--text-secondary)]/30 sm:hidden"
          aria-hidden="true"
        />
        {(title || subtitle) && (
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              {subtitle && (
                <p className="text-xs font-semibold text-[var(--accent)]">
                  {subtitle}
                </p>
              )}
              {title && (
                <h2 className="font-editorial text-xl font-normal text-[var(--text-primary)]">
                  {title}
                </h2>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              Loka
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
