import { useEffect, useState } from 'react';
import { BottomNav, type NavTab } from './components/layout/BottomNav';
import { QuickAddSheet } from './components/ui/QuickAddSheet';
import { db, ensureSettings, useAppSettings } from './db/db';
import {
  hasPendingLocalChanges,
  isGitHubSyncConfigured,
  pullAllHealthData,
  pullHampaData,
  scheduleAutoSync,
} from './db/githubSync';
import { toDateKey } from './domain/dates';
import { applyTheme } from './domain/theme';
import { CalendarPage, type CalendarViewState } from './pages/CalendarPage';
import { DayViewPage } from './pages/DayViewPage';
import { DiaryPage } from './pages/DiaryPage';
import { HomePage } from './pages/HomePage';
import { InsightsPage, type InsightsSubTab } from './pages/InsightsPage';
import { QuickMoodPage } from './pages/QuickMoodPage';
import { SettingsPage } from './pages/SettingsPage';
import { ThoughtRecordDetailPage } from './pages/ThoughtRecordDetailPage';
import { ThoughtRecordPage } from './pages/ThoughtRecordPage';

type RouteState =
  | { view: 'home' }
  | { view: 'calendar' }
  | { view: 'insights'; subTab?: InsightsSubTab }
  | { view: 'diary'; dateKey: string; section?: 'morning' | 'evening' }
  | { view: 'day'; dateKey: string; returnTo: RouteState }
  | { view: 'record-detail'; recordId: string; returnTo: RouteState }
  | { view: 'settings'; returnTo: RouteState }
  | {
      view: 'thought-record';
      recordId: string | null;
      initialColumn: 1 | 2 | 3 | 4;
      initialDateKey?: string;
      openInPager?: boolean;
      instanceKey: number;
      returnTo: RouteState;
    }
  | {
      view: 'quick-mood';
      entryId: string | null;
      initialDateKey?: string;
      instanceKey: number;
      returnTo: RouteState;
    };

function getActiveTab(route: RouteState): NavTab {
  if (route.view === 'home' || route.view === 'calendar' || route.view === 'insights') {
    return route.view;
  }
  if (route.view === 'diary') {
    return 'calendar';
  }
  return getActiveTab(route.returnTo);
}

export function App() {
  const [route, setRoute] = useState<RouteState>({ view: 'home' });
  const [instanceSeq, setInstanceSeq] = useState(1);
  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    mode: 'menu' | 'memory';
  }>({ open: false, mode: 'menu' });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [calendarState, setCalendarState] = useState<CalendarViewState>(() => {
    const today = toDateKey();
    return {
      viewMode: 'month',
      selectedDateKey: today,
      anchorDateKey: today,
    };
  });

  const settings = useAppSettings();

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  useEffect(() => {
    ensureSettings()
      .then((s) => {
        applyTheme(s.theme);
        if (isGitHubSyncConfigured(s) && navigator.onLine !== false) {
          void pullHampaData(db).catch(() => {});
          void pullAllHealthData(db).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onOnline = () => {
      db.settings
        .get('main')
        .then((s) => {
          if (!isGitHubSyncConfigured(s)) return;
          if (hasPendingLocalChanges()) {
            scheduleAutoSync(db);
          } else {
            void pullHampaData(db).catch(() => {});
          }
          void pullAllHealthData(db).catch(() => {});
        })
        .catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  const openNewThoughtRecord = (initialDateKey?: string) => {
    const nextKey = instanceSeq + 1;
    setInstanceSeq(nextKey);
    setRoute({
      view: 'thought-record',
      recordId: null,
      initialColumn: 1,
      initialDateKey,
      openInPager: false,
      instanceKey: nextKey,
      returnTo: route,
    });
  };

  const openExistingThoughtRecordEdit = (
    id: string,
    initialColumn: 1 | 2 | 3 | 4 = 1,
    openInPager = initialColumn === 4,
    returnToOverride?: RouteState,
  ) => {
    const nextKey = instanceSeq + 1;
    setInstanceSeq(nextKey);
    setRoute({
      view: 'thought-record',
      recordId: id,
      initialColumn,
      openInPager,
      instanceKey: nextKey,
      returnTo: returnToOverride ?? route,
    });
  };

  const openThoughtRecordDetail = (id: string) => {
    setRoute({
      view: 'record-detail',
      recordId: id,
      returnTo: route,
    });
  };

  const openNewQuickMood = (initialDateKey?: string) => {
    const nextKey = instanceSeq + 1;
    setInstanceSeq(nextKey);
    setRoute({
      view: 'quick-mood',
      entryId: null,
      initialDateKey,
      instanceKey: nextKey,
      returnTo: route,
    });
  };

  const openExistingQuickMood = (id: string) => {
    const nextKey = instanceSeq + 1;
    setInstanceSeq(nextKey);
    setRoute({
      view: 'quick-mood',
      entryId: id,
      instanceKey: nextKey,
      returnTo: route,
    });
  };

  const openDayView = (dateKey: string) => {
    setRoute({ view: 'day', dateKey, returnTo: route });
  };

  const handleSelectTab = (tab: NavTab) => {
    window.scrollTo({ top: 0 });
    if (tab === 'insights') {
      setRoute({ view: 'insights', subTab: 'health' });
    } else {
      setRoute({ view: tab });
    }
  };

  const activeTab = getActiveTab(route);

  return (
    <div
      className={`min-h-dvh bg-[var(--bg-page)] text-[var(--text-primary)] ${
        settings.privacyBlur ? 'privacy-active' : ''
      }`}
    >
      {toastMsg && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-4 top-4 z-[60] flex justify-center"
        >
          <div className="rounded-full bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] shadow-lg">
            {toastMsg}
          </div>
        </div>
      )}

      <main>
        {route.view === 'home' && (
          <HomePage
            onOpenThoughtRecordDetail={openThoughtRecordDetail}
            onOpenThoughtRecordEdit={(id, col) =>
              openExistingThoughtRecordEdit(id, col, col === 4)
            }
            onOpenQuickMood={openExistingQuickMood}
            onOpenDayView={openDayView}
            onOpenCalendar={() => setRoute({ view: 'calendar' })}
            onOpenSettings={() =>
              setRoute({ view: 'settings', returnTo: route })
            }
          />
        )}

        {route.view === 'insights' && (
          <InsightsPage
            initialSubTab={route.subTab}
            onOpenSettings={() =>
              setRoute({ view: 'settings', returnTo: route })
            }
            onOpenAddMemory={() =>
              setQuickAddState({ open: true, mode: 'memory' })
            }
          />
        )}

        {route.view === 'calendar' && (
          <CalendarPage
            viewState={calendarState}
            onChangeViewState={setCalendarState}
            onOpenThoughtRecordDetail={openThoughtRecordDetail}
            onOpenQuickMood={openExistingQuickMood}
            onOpenDiary={(dateKey) => setRoute({ view: 'diary', dateKey })}
            onOpenDayView={openDayView}
          />
        )}

        {route.view === 'day' && (
          <DayViewPage
            dateKey={route.dateKey}
            onBack={() => setRoute(route.returnTo)}
            onOpenDiary={(dateKey, section) =>
              setRoute({ view: 'diary', dateKey, section })
            }
            onOpenThoughtRecord={openThoughtRecordDetail}
            onOpenQuickMood={openExistingQuickMood}
            onNewThoughtRecord={(dk) => openNewThoughtRecord(dk)}
            onNewQuickMood={(dk) => openNewQuickMood(dk)}
          />
        )}

        {route.view === 'record-detail' && (
          <ThoughtRecordDetailPage
            recordId={route.recordId}
            onBack={() => setRoute(route.returnTo)}
            onEdit={(id, col) =>
              openExistingThoughtRecordEdit(id, col ?? 1, col === 4, route.returnTo)
            }
          />
        )}

        {route.view === 'diary' && (
          <DiaryPage
            selectedDateKey={route.dateKey}
            initialSection={route.section}
            onChangeDateKey={(dateKey) => setRoute({ view: 'diary', dateKey })}
            onOpenSettings={() =>
              setRoute({ view: 'settings', returnTo: route })
            }
            onOpenQuickMood={(dk) => openNewQuickMood(dk)}
          />
        )}

        {route.view === 'settings' && (
          <SettingsPage onBack={() => setRoute(route.returnTo)} />
        )}

        {route.view === 'thought-record' && (
          <ThoughtRecordPage
            key={route.instanceKey}
            recordId={route.recordId}
            initialColumn={route.initialColumn}
            initialDateKey={route.initialDateKey}
            openInPager={route.openInPager}
            onBack={() => setRoute(route.returnTo)}
          />
        )}

        {route.view === 'quick-mood' && (
          <QuickMoodPage
            key={route.instanceKey}
            entryId={route.entryId}
            initialDateKey={route.initialDateKey}
            onBack={() => setRoute(route.returnTo)}
            onConvertToThoughtRecord={(newRecordId) =>
              openExistingThoughtRecordEdit(newRecordId, 1, false, route.returnTo)
            }
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenQuickAdd={() => setQuickAddState({ open: true, mode: 'menu' })}
      />

      <QuickAddSheet
        open={quickAddState.open}
        initialMode={quickAddState.mode}
        onClose={() => setQuickAddState({ open: false, mode: 'menu' })}
        onNewQuickMood={() => openNewQuickMood()}
        onNewThoughtRecord={() => openNewThoughtRecord()}
        onMemorySaved={showToast}
      />
    </div>
  );
}

export default App;
