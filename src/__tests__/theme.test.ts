import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultDaySection, resolveDarkMode } from '../domain/theme';

describe('theme domain logic', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('maps 05:00–15:59 to morning and 16:00–04:59 to evening', () => {
    expect(getDefaultDaySection(new Date(2026, 11, 30, 4, 59))).toBe('evening');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 5, 0))).toBe('morning');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 12, 0))).toBe('morning');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 15, 59))).toBe('morning');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 16, 0))).toBe('evening');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 23, 59))).toBe('evening');
    expect(getDefaultDaySection(new Date(2026, 11, 30, 0, 0))).toBe('evening');
  });

  it('resolves dark mode for explicit preferences and auto section', () => {
    expect(resolveDarkMode('light', 'evening')).toBe(false);
    expect(resolveDarkMode('dark', 'morning')).toBe(true);
    expect(resolveDarkMode('auto', 'morning')).toBe(false);
    expect(resolveDarkMode('auto', 'evening')).toBe(true);
  });

  it('falls back to current time for auto when no activeSection is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    expect(resolveDarkMode('auto')).toBe(false);

    vi.setSystemTime(new Date(2026, 11, 30, 16, 0));
    expect(resolveDarkMode('auto')).toBe(true);
  });
});
