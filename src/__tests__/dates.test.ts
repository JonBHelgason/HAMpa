import { describe, expect, it } from 'vitest';
import {
  formatIcelandicDate,
  formatRelativeAge,
  getLogicalTodayKey,
  getMondayOfWeek,
  getMonthGrid,
  parseDateKey,
  shiftDateKey,
  toDateKey,
  toLocalDatetimeValue,
} from '../domain/dates';

describe('dates', () => {
  it('computes logical todayKey using 05:00–04:59 daily rhythm', () => {
    expect(getLogicalTodayKey(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
    expect(getLogicalTodayKey(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-30');
    expect(getLogicalTodayKey(new Date(2026, 11, 31, 0, 50))).toBe('2026-12-30');
    expect(getLogicalTodayKey(new Date(2026, 11, 31, 4, 59))).toBe('2026-12-30');
    expect(getLogicalTodayKey(new Date(2026, 11, 31, 5, 0))).toBe('2026-12-31');
    // Handles year rollback across midnight on Jan 1
    expect(getLogicalTodayKey(new Date(2027, 0, 1, 0, 30))).toBe('2026-12-31');
  });

  it('anchors parseDateKey at local noon and rejects invalid dates', () => {
    const valid = parseDateKey('2026-12-24');
    expect(valid.getFullYear()).toBe(2026);
    expect(valid.getMonth()).toBe(11);
    expect(valid.getDate()).toBe(24);
    expect(valid.getHours()).toBe(12);

    expect(Number.isNaN(parseDateKey('2026-02-30').getTime())).toBe(true);
    expect(Number.isNaN(parseDateKey('2026-13-01').getTime())).toBe(true);
    expect(Number.isNaN(parseDateKey('not-a-date').getTime())).toBe(true);
  });

  it('shifts across leap years and year boundaries', () => {
    expect(shiftDateKey('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftDateKey('2024-02-29', 1)).toBe('2024-03-01');
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDateKey('invalid', 5)).toBe('invalid');
  });

  it('computes Monday of the week for both Sunday and Monday', () => {
    // 2026-12-27 is Sunday -> Monday should be 2026-12-21
    const sun = parseDateKey('2026-12-27');
    expect(toDateKey(getMondayOfWeek(sun))).toBe('2026-12-21');
    // 2026-12-28 is Monday -> Monday should be 2026-12-28
    const mon = parseDateKey('2026-12-28');
    expect(toDateKey(getMondayOfWeek(mon))).toBe('2026-12-28');
  });

  it('builds month grid with multiples of 7 cells', () => {
    const feb2026 = getMonthGrid(2026, 1); // Feb 2026 starts on Sunday (35 cells)
    expect(feb2026.length % 7).toBe(0);
    expect(feb2026).toHaveLength(35);
    expect(feb2026.filter((c) => c.inCurrentMonth)).toHaveLength(28);

    const dec2026 = getMonthGrid(2026, 11); // Dec 2026 starts Tuesday (35 cells)
    expect(dec2026.length % 7).toBe(0);
    expect(dec2026.filter((c) => c.inCurrentMonth)).toHaveLength(31);
  });

  it('handles invalid inputs gracefully in formatters', () => {
    expect(formatIcelandicDate('2026-12-24')).toContain('24. desember 2026');
    expect(formatIcelandicDate('invalid')).toBe('invalid');
    expect(formatRelativeAge('not-an-iso', new Date('2026-12-24T12:00:00Z'))).toBe('');
    expect(
      formatRelativeAge('2026-12-24T12:00:00Z', new Date('2026-12-24T12:00:30Z')),
    ).toBe('Rétt í þessu');
    expect(
      formatRelativeAge('2026-12-24T11:55:00Z', new Date('2026-12-24T12:00:00Z')),
    ).toBe('Fyrir 5 mín.');
    expect(
      formatRelativeAge('2026-12-24T10:00:00Z', new Date('2026-12-24T12:00:00Z')),
    ).toBe('Fyrir 2 klst.');
    expect(
      formatRelativeAge('2026-12-23T12:00:00Z', new Date('2026-12-24T12:00:00Z')),
    ).toBe('Fyrir 1 degi');
  });

  it('formats local datetime-local input value and rejects invalid iso', () => {
    const sample = new Date(2026, 11, 24, 9, 5, 0);
    expect(toLocalDatetimeValue(sample.toISOString())).toBe('2026-12-24T09:05');
    expect(toLocalDatetimeValue('bad-iso')).toBe('');
  });
});
