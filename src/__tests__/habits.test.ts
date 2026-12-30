import { describe, expect, it } from 'vitest';
import type { DiaryEntry, EveningHabitDef, GarminDayRecord } from '../db/schema';
import {
  appendMemoryToStory,
  computeHabitHeatmap,
  computeHabitStrength,
  getHabitPeriod,
  resolveHabitDayStatus,
} from '../domain/habits';

describe('habits domain logic', () => {
  const stepsHabit: EveningHabitDef = {
    id: 'habit-steps-8k',
    label: '8.000+ skref',
    active: true,
    autoRule: { metric: 'steps', minValue: 8000 },
  };

  it('defaults habit period to evening and preserves explicit morning period', () => {
    expect(getHabitPeriod({ period: undefined })).toBe('evening');
    expect(getHabitPeriod({ period: 'evening' })).toBe('evening');
    expect(getHabitPeriod({ period: 'morning' })).toBe('morning');
  });

  it('resolves morning habits and falls back across periods when a habit is moved', () => {
    const morningHabit: EveningHabitDef = {
      id: 'habit-water',
      label: 'Vatn að morgni',
      active: true,
      period: 'morning',
    };
    const loggedInMorning: DiaryEntry = {
      dateKey: '2026-12-28',
      updatedAt: '2026-12-28T08:00:00Z',
      morning: {
        habits: [{ habitId: 'habit-water', label: 'Vatn að morgni', answer: true }],
      },
    };
    expect(resolveHabitDayStatus(morningHabit, loggedInMorning)).toEqual({
      status: 'done',
      isAuto: false,
    });

    // If moved from morning to evening, historical morning entry still resolves
    const movedToEvening: EveningHabitDef = { ...morningHabit, period: 'evening' };
    expect(resolveHabitDayStatus(movedToEvening, loggedInMorning)).toEqual({
      status: 'done',
      isAuto: false,
    });

    // And vice versa: logged in evening, moved to morning
    const loggedInEvening: DiaryEntry = {
      dateKey: '2026-12-29',
      updatedAt: '2026-12-29T21:00:00Z',
      evening: {
        habits: [{ habitId: 'habit-water', label: 'Vatn að morgni', answer: null, skipped: true }],
      },
    };
    expect(resolveHabitDayStatus(morningHabit, loggedInEvening)).toEqual({
      status: 'skipped',
      isAuto: false,
    });
  });

  it('auto-completes from Garmin when no manual entry exists, and respects manual override', () => {
    const garmin: GarminDayRecord = { steps: 9420 };
    expect(resolveHabitDayStatus(stepsHabit, undefined, garmin)).toEqual({
      status: 'done',
      isAuto: true,
      autoLabel: 'Garmin · 9.420 skref',
    });

    const manualSkip: DiaryEntry = {
      dateKey: '2026-12-28',
      updatedAt: '2026-12-28T20:00:00Z',
      evening: {
        habits: [{ habitId: 'habit-steps-8k', label: '8.000+ skref', answer: null, skipped: true }],
      },
    };
    expect(resolveHabitDayStatus(stepsHabit, manualSkip, garmin)).toEqual({
      status: 'skipped',
      isAuto: false,
    });

    const manualNo: DiaryEntry = {
      dateKey: '2026-12-28',
      updatedAt: '2026-12-28T20:00:00Z',
      evening: {
        habits: [{ habitId: 'habit-steps-8k', label: '8.000+ skref', answer: false }],
      },
    };
    expect(resolveHabitDayStatus(stepsHabit, manualNo, garmin)).toEqual({
      status: 'none',
      isAuto: false,
    });
  });

  it('preserves Loop habit strength on skipped days and rewards consistency', () => {
    const habit: EveningHabitDef = { id: 'h1', label: 'Hvíld', active: true };
    const entries: DiaryEntry[] = [];
    for (let d = 10; d <= 20; d++) {
      const dk = `2026-12-${String(d).padStart(2, '0')}`;
      entries.push({
        dateKey: dk,
        updatedAt: `${dk}T20:00:00Z`,
        evening: {
          habits: [{ habitId: 'h1', label: 'Hvíld', answer: true }],
        },
      });
    }

    const strengthBeforeSkip = computeHabitStrength(habit, entries, {}, '2026-12-20', 30);
    expect(strengthBeforeSkip).toBeGreaterThan(30);

    const withSkip: DiaryEntry[] = [
      ...entries,
      {
        dateKey: '2026-12-21',
        updatedAt: '2026-12-21T20:00:00Z',
        evening: {
          habits: [{ habitId: 'h1', label: 'Hvíld', answer: null, skipped: true }],
        },
      },
    ];
    const strengthAfterSkip = computeHabitStrength(habit, withSkip, {}, '2026-12-21', 30);
    expect(strengthAfterSkip).toBe(strengthBeforeSkip);

    const strengthAfterMiss = computeHabitStrength(habit, entries, {}, '2026-12-22', 30);
    expect(strengthAfterMiss).toBeLessThan(strengthBeforeSkip);
  });

  it('computes unified daily heatmap ratios combining morning and evening habits and excluding skipped', () => {
    const h1: EveningHabitDef = { id: 'h1', label: 'A', active: true, period: 'morning' };
    const h2: EveningHabitDef = { id: 'h2', label: 'B', active: true, period: 'evening' };
    const entries: DiaryEntry[] = [
      {
        dateKey: '2026-12-28',
        updatedAt: '2026-12-28T20:00:00Z',
        morning: {
          habits: [{ habitId: 'h1', label: 'A', answer: true }],
        },
        evening: {
          habits: [{ habitId: 'h2', label: 'B', answer: null, skipped: true }],
        },
      },
    ];
    const map = computeHabitHeatmap([h1, h2], entries, {}, '2026-12-28', 7);
    expect(map).toHaveLength(7);
    expect(map[6]).toMatchObject({
      dateKey: '2026-12-28',
      doneCount: 1,
      skippedCount: 1,
      ratio: 1,
    });
  });

  it('appends memories cleanly into Saga mín under ## Minningar', () => {
    const fresh = appendMemoryToStory('', 'Fór í góðan göngutúr í frostinu.', '2026-12-28', '14:30');
    expect(fresh).toContain('# Saga mín');
    expect(fresh).toContain('## Minningar');
    expect(fresh).toContain('28. desember 2026 · kl. 14:30');
    expect(fresh).toContain('Fór í góðan göngutúr í frostinu.');

    const existing = '# Saga mín\n\nStutt inngangsorð.\n\n## Annað\n\nTexti hér.';
    const withSection = appendMemoryToStory(existing, 'Góð stund með fjölskyldu.', '2026-12-28');
    expect(withSection).toContain('## Minningar');
    expect(withSection).toContain('Góð stund með fjölskyldu.');

    const insertedBeforeNext = appendMemoryToStory(
      '# Saga mín\n\n## Minningar\n\n- Fyrsta minning\n\n## Áfangar\n\n- Eitthvað',
      'Önnur minning',
      '2026-12-28',
    );
    const minningarIdx = insertedBeforeNext.indexOf('## Minningar');
    const secondIdx = insertedBeforeNext.indexOf('Önnur minning');
    const afangarIdx = insertedBeforeNext.indexOf('## Áfangar');
    expect(secondIdx).toBeGreaterThan(minningarIdx);
    expect(secondIdx).toBeLessThan(afangarIdx);
  });
});
