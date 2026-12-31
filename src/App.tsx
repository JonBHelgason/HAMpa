import { useEffect, useRef, useState } from 'react';
import { BottomNav, type NavTab } from './components/layout/BottomNav';
import { QuickMoodSheet } from './components/sheets/QuickMoodSheet';
import {
  ThoughtRecordSheet,
  type ThoughtSheetMode,
} from './components/sheets/ThoughtRecordSheet';
import { QuickAddSheet } from './components/ui/QuickAddSheet';
import { db, ensureSettings, useAppSettings } from './db/db';
import {
  hasPendingLocalChanges,
  isGitHubSyncConfigured,
  pullAllHealthData,
  pullHampaData,
  scheduleAutoSync,
} from './db/githubSync';
import { getLogicalTodayKey, toDateKey } from './domain/dates';
import {
  applyTheme,
  type DaySection,
  getDefaultDaySection,
} from './domain/theme';
import { CalendarPage, type CalendarViewState } from './pages/CalendarPage';
import { DayViewPage } from './pages/DayViewPage';
import { DiaryPage } from './pages/DiaryPage';
import { HomePage } from './pages/HomePage';
import { InsightsPage, type InsightsSubTab } from './pages/InsightsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ThoughtRecordDetailPage } from './pages/ThoughtRecordDetailPage';

type RouteState =
  | { view: 'home' }
  | { view: 'calendar' }
  | { view: 'insights'; subTab?: InsightsSubTab }
  | { view: 'diary'; dateKey: string; section?: 'morning' | 'evening' }
  | { view: 'day'; dateKey: string; returnTo: RouteState }
  | { view: 'record-detail'; recordId: string; returnTo: RouteState }
  | { view: 'settings'; returnTo: RouteState };

function getActiveTab(route: RouteState): NavTab {
  if (
    route.view === 'home' ||
    route.view === 'calendar' ||
    route.view === 'insights'
  ) {
    return route.view;
  }
  if (route.view === 'diary') {
    return 'calendar';
  }
  return getActiveTab(route.returnTo);
}

export function App() {
  const [route, setRoute] = useState<RouteState>({ view: 'home' });
  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    mode: 'menu' | 'memory';
  }>({ open: false, mode: 'menu' });
  const [moodSheet, setMoodSheet] = useState<{
    open: boolean;
    entryId: string | null;
    initialDateKey?: string;
  }>({ open: false, entryId: null });
  const [thoughtSheet, setThoughtSheet] = useState<{
    open: boolean;
    recordId: string | null;
    mode: ThoughtSheetMode;
    initialDateKey?: string;
  }>({ open: false, recordId: null, mode: 'catch' });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [calendarState, setCalendarState] = useState<CalendarViewState>(() => {
    const today = toDateKey();
    return {
      viewMode: 'month',
      selectedDateKey: today,
      anchorDateKey: today,
    };
  });
  const [homeSection, setHomeSection] = useState<DaySection>(() =>
    getDefaultDaySection(),
  );
  const [logicalTodayKey, setLogicalTodayKey] = useState<string>(() =>
    getLogicalTodayKey(),
  );
  const lastAutoSectionRef = useRef<DaySection>(getDefaultDaySection());

  const settings = useAppSettings();

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  useEffect(() => {
    const syncAutoSection = () => {
      const next = getDefaultDaySection();
      if (next !== lastAutoSectionRef.current) {
        lastAutoSectionRef.current = next;
        setHomeSection(next);
      }
      const nextToday = getLogicalTodayKey();
      setLogicalTodayKey((prev) => (prev === nextToday ? prev : nextToday));
    };
    const interval = window.setInterval(syncAutoSection, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncAutoSection();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    ensureSettings()
      .then((s) => {
        applyTheme(s.theme, lastAutoSectionRef.current);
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
    applyTheme(settings.theme, homeSection);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system', homeSection);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme, homeSection]);

  const openNewThoughtRecord = (initialDateKey?: string) => {
    setThoughtSheet({
      open: true,
      recordId: null,
      mode: 'catch',
      initialDateKey,
    });
  };

  const openExistingThoughtRecordEdit = (
    id: string,
    initialColumn: 1 | 2 | 3 | 4 = 1,
  ) => {
    setThoughtSheet({
      open: true,
      recordId: id,
      mode: initialColumn === 4 ? 'reappraise' : 'catch',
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
    setMoodSheet({
      open: true,
      entryId: null,
      initialDateKey,
    });
  };

  const openExistingQuickMood = (id: string) => {
    setMoodSheet({
      open: true,
      entryId: id,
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
            todayKey={logicalTodayKey}
            diarySection={homeSection}
            onChangeDiarySection={setHomeSection}
            onOpenThoughtRecordDetail={openThoughtRecordDetail}
            onOpenThoughtRecordEdit={(id, col) =>
              openExistingThoughtRecordEdit(id, col)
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
              openExistingThoughtRecordEdit(id, col ?? 1)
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

      <QuickMoodSheet
        open={moodSheet.open}
        entryId={moodSheet.entryId}
        initialDateKey={moodSheet.initialDateKey}
        onClose={() => setMoodSheet({ open: false, entryId: null })}
        onSaved={showToast}
        onConvertToThought={(newRecordId) =>
          setThoughtSheet({
            open: true,
            recordId: newRecordId,
            mode: 'catch',
          })
        }
      />

      <ThoughtRecordSheet
        open={thoughtSheet.open}
        recordId={thoughtSheet.recordId}
        initialMode={thoughtSheet.mode}
        initialDateKey={thoughtSheet.initialDateKey}
        onClose={() =>
          setThoughtSheet({ open: false, recordId: null, mode: 'catch' })
        }
        onSaved={showToast}
      />
    </div>
  );
}

export default App;
