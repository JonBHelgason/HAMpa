import { useEffect, useState } from 'react';
import { BottomNav, type NavTab } from './components/layout/BottomNav';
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
import { HealthPage } from './pages/HealthPage';
import { HomePage } from './pages/HomePage';
import { PatternsPage } from './pages/PatternsPage';
import { QuickMoodPage } from './pages/QuickMoodPage';
import { SettingsPage } from './pages/SettingsPage';
import { ThoughtRecordDetailPage } from './pages/ThoughtRecordDetailPage';
import { ThoughtRecordPage } from './pages/ThoughtRecordPage';

type RouteState =
  | { view: 'home' }
  | { view: 'health' }
  | { view: 'calendar' }
  | { view: 'diary'; dateKey: string; section?: 'morning' | 'evening' }
  | { view: 'patterns' }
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
  if (
    route.view === 'home' ||
    route.view === 'health' ||
    route.view === 'calendar' ||
    route.view === 'diary' ||
    route.view === 'patterns'
  ) {
    return route.view;
  }
  return getActiveTab(route.returnTo);
}

export function App() {
  const [route, setRoute] = useState<RouteState>({ view: 'home' });
  const [instanceSeq, setInstanceSeq] = useState(1);
  const [calendarState, setCalendarState] = useState<CalendarViewState>(() => {
    const today = toDateKey();
    return {
      viewMode: 'month',
      selectedDateKey: today,
      anchorDateKey: today,
    };
  });

  const settings = useAppSettings();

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
    if (tab === 'diary') {
      setRoute({ view: 'diary', dateKey: toDateKey() });
    } else {
      setRoute({ view: tab });
    }
  };

  const activeTab = getActiveTab(route);

  return (
    <div className="min-h-dvh bg-[var(--bg-page)] text-[var(--text-primary)]">
      <main>
        {route.view === 'home' && (
          <HomePage
            onNewThoughtRecord={() => openNewThoughtRecord()}
            onOpenThoughtRecordDetail={openThoughtRecordDetail}
            onOpenThoughtRecordEdit={(id, col) =>
              openExistingThoughtRecordEdit(id, col, col === 4)
            }
            onNewQuickMood={() => openNewQuickMood()}
            onOpenQuickMood={openExistingQuickMood}
            onOpenDayView={openDayView}
            onOpenSettings={() =>
              setRoute({ view: 'settings', returnTo: route })
            }
          />
        )}

        {route.view === 'health' && (
          <HealthPage
            onOpenSettings={() =>
              setRoute({ view: 'settings', returnTo: route })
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

        {route.view === 'patterns' && <PatternsPage />}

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

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />
    </div>
  );
}

export default App;
