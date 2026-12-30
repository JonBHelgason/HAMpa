import type { ThemePreference } from '../db/schema';

export type DaySection = 'morning' | 'evening';

const THEME_STORAGE_KEY = 'hampa-theme';

/**
 * 05:00–15:59 is morning (light mode); 16:00–04:59 is evening (dark mode).
 */
export function getDefaultDaySection(now: Date = new Date()): DaySection {
  const hour = now.getHours();
  return hour >= 5 && hour < 16 ? 'morning' : 'evening';
}

export function resolveDarkMode(
  preference: ThemePreference,
  activeSection?: DaySection,
): boolean {
  if (preference === 'dark') return true;
  if (preference === 'light') return false;
  if (preference === 'auto') {
    return (activeSection ?? getDefaultDaySection()) === 'evening';
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function applyTheme(
  preference: ThemePreference,
  activeSection?: DaySection,
): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage quota / privacy errors
  }

  const isDark = resolveDarkMode(preference, activeSection);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? '#161412' : '#F7F4EF');
  }
}
