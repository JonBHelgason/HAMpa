import { describe, expect, it } from 'vitest';
import {
  buildHealthSeries,
  findMilestoneX,
} from '../components/charts/HealthCharts';
import type { DiaryEntry, GarminDayRecord, WeightEntry } from '../db/schema';

describe('HealthCharts helpers', () => {
  it('backfills empty days for 7d and 30d timeframes', () => {
    const garmin: Record<string, GarminDayRecord> = {
      '2026-12-24': { sleep_hrs: 7.5 },
    };
    const s7 = buildHealthSeries('7d', garmin, [], [], '2026-12-24');
    expect(s7).toHaveLength(7);
    expect(s7[0]?.key).toBe('2026-12-18');
    expect(s7[6]?.sleepHrs).toBe(7.5);
    expect(s7[0]?.sleepHrs).toBeNull();

    const s30 = buildHealthSeries('30d', garmin, [], [], '2026-12-24');
    expect(s30).toHaveLength(30);
  });

  it('keeps 90d sparse daily and prefers weights entries over garmin weight_kg', () => {
    const garmin: Record<string, GarminDayRecord> = {
      '2026-12-01': { sleep_hrs: 7, weight_kg: 90.0 },
      '2026-12-10': { sleep_hrs: 8, weight_kg: 89.5 },
    };
    const weights: WeightEntry[] = [
      { id: 'w1', dateKey: '2026-12-01', kg: 88.2, source: 'beurer' },
    ];
    const diary: DiaryEntry[] = [
      {
        dateKey: '2026-12-10',
        updatedAt: '2026-12-10T21:00:00Z',
        morning: { mood: 2, energy: 3 },
        evening: { mood: 4, interest: 5, habits: [] },
      },
    ];

    const series = buildHealthSeries('90d', garmin, weights, diary, '2026-12-24');
    expect(series).toHaveLength(2);
    expect(series[0]?.weightKg).toBe(88.2);
    expect(series[1]?.weightKg).toBe(89.5);
    expect(series[1]?.moodAvg).toBe(3); // mean of morning 2 and evening 4
    expect(series[1]?.energyAvg).toBe(3);
    expect(series[1]?.interestAvg).toBe(5);
  });

  it('aggregates 1y by Monday-Sunday calendar weeks and 6y by full months', () => {
    const garmin: Record<string, GarminDayRecord> = {
      '2026-12-21': { sleep_hrs: 6 }, // Monday
      '2026-12-27': { sleep_hrs: 8 }, // Sunday same week
      '2026-11-15': { sleep_hrs: 7 },
    };
    const s1y = buildHealthSeries('1y', garmin, [], [], '2026-12-27');
    expect(s1y).toHaveLength(2);
    const decWeek = s1y[1]!;
    expect(decWeek.startDate).toBe('2026-12-21');
    expect(decWeek.endDate).toBe('2026-12-27');
    expect(decWeek.sleepHrs).toBe(7);

    const s6y = buildHealthSeries('6y', garmin, [], [], '2026-12-27');
    expect(s6y).toHaveLength(2);
    expect(s6y[0]?.startDate).toBe('2026-11-01');
    expect(s6y[0]?.endDate).toBe('2026-11-30');
    expect(s6y[1]?.startDate).toBe('2026-12-01');
    expect(s6y[1]?.endDate).toBe('2026-12-31');
  });

  it('interpolates findMilestoneX on sparse 90d, snaps in 1y bucket, and rejects out-of-range dates', () => {
    const sparse = buildHealthSeries(
      '90d',
      {
        '2026-12-01': { sleep_hrs: 7 },
        '2026-12-11': { sleep_hrs: 7 },
      },
      [],
      [],
      '2026-12-24',
    );
    const xForIndex = (i: number) => i * 100;
    expect(findMilestoneX(sparse, '2026-12-06', xForIndex)).toBeCloseTo(50, 1);
    expect(findMilestoneX(sparse, '2026-11-30', xForIndex)).toBeNull();
    expect(findMilestoneX(sparse, '2026-12-12', xForIndex)).toBeNull();

    const weekly = buildHealthSeries(
      '1y',
      { '2026-12-21': { sleep_hrs: 7 } },
      [],
      [],
      '2026-12-27',
    );
    // 2026-12-24 falls inside the 2026-12-21..2026-12-27 week bucket
    expect(findMilestoneX(weekly, '2026-12-24', () => 42)).toBe(42);
  });
});
