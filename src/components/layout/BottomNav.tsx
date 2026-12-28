import { CalendarDays, Plus, Sun, TrendingUp } from 'lucide-react';

export type NavTab = 'home' | 'calendar' | 'insights';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickAdd: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  Icon: typeof Sun;
}> = [
  { id: 'home', label: 'Í dag', Icon: Sun },
  { id: 'calendar', label: 'Dagatal', Icon: CalendarDays },
  { id: 'insights', label: 'Innsýn', Icon: TrendingUp },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
}: BottomNavProps) {
  return (
    <div
      className="bottom-nav-safe pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pt-6"
      style={{
        background:
          'linear-gradient(to top, var(--bg-page) 56%, transparent 100%)',
      }}
    >
      <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-2.5">
        <nav
          aria-label="Aðalvalmynd"
          className="grid flex-1 grid-cols-3 rounded-full border border-[var(--border-strong)] p-1.5 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--nav-bg)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.08)',
          }}
        >
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className="h-[17px] w-[17px] shrink-0"
                  strokeWidth={isActive ? 2.2 : 1.8}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenQuickAdd}
          aria-label="Ný skráning"
          className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-lg transition-transform hover:bg-[var(--accent-hover)] active:scale-95"
        >
          <Plus className="h-6 w-6" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
