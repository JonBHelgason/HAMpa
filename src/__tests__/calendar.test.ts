import { describe, expect, it } from 'vitest';
import type { QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { computeDayEmotionBlend } from '../domain/calendar';

describe('calendar emotion blend', () => {
  it('uses initial intensityBefore (not intensityAfter) plus quick moods and normalizes ratios to 1', () => {
    const records: ThoughtRecord[] = [
      {
        id: 'tr-1',
        dateKey: '2026-11-25',
        createdAt: '2026-11-25T10:00:00.000Z',
        updatedAt: '2026-11-25T10:30:00.000Z',
        status: 'completed',
        situation: { description: 'Fundur', tags: [] },
        emotions: [
          {
            id: 'e1',
            emotionId: 'otti.kvidi',
            intensityBefore: 6,
            intensityAfter: 1, // must NOT affect calendar ring
          },
          {
            id: 'e2',
            emotionId: 'depurd.sorg',
            intensityBefore: 2,
            intensityAfter: 1,
          },
        ],
        thoughts: [],
        thoughtGroups: [],
      },
    ];

    const moods: QuickMoodEntry[] = [
      {
        id: 'qm-1',
        dateKey: '2026-11-25',
        createdAt: '2026-11-25T16:00:00.000Z',
        updatedAt: '2026-11-25T16:00:00.000Z',
        emotions: [
          {
            id: 'qe1',
            emotionId: 'hamingja.ro',
            intensity: 2,
          },
        ],
        note: '',
      },
    ];

    const segments = computeDayEmotionBlend(records, moods, '2026-11-25');
    expect(segments).toHaveLength(3);

    const otti = segments.find((s) => s.coreId === 'otti');
    const depurd = segments.find((s) => s.coreId === 'depurd');
    const hamingja = segments.find((s) => s.coreId === 'hamingja');

    expect(otti?.ratio).toBeCloseTo(0.6, 5);
    expect(depurd?.ratio).toBeCloseTo(0.2, 5);
    expect(hamingja?.ratio).toBeCloseTo(0.2, 5);

    const sumRatio = segments.reduce((acc, s) => acc + s.ratio, 0);
    expect(sumRatio).toBeCloseTo(1, 5);
  });

  it('includes Mood Meter quadrant words and custom emotions alongside wheel nodes', () => {
    const moods: QuickMoodEntry[] = [
      {
        id: 'qm-mix',
        dateKey: '2026-12-24',
        createdAt: '2026-12-24T12:00:00.000Z',
        updatedAt: '2026-12-24T12:00:00.000Z',
        emotions: [
          { id: '1', emotionId: 'otti.kvidi', intensity: 5 },
          { id: '2', emotionId: 'quad.rautt.pirringur', intensity: 3 },
          { id: '3', emotionId: 'custom:Tómleiki', intensity: 2 },
        ],
        note: '',
      },
    ];

    const segments = computeDayEmotionBlend([], moods, '2026-12-24');
    expect(segments).toHaveLength(3);
    expect(segments.find((s) => s.coreId === 'otti')?.ratio).toBeCloseTo(0.5, 5);
    expect(segments.find((s) => s.coreId === 'quad.rautt')?.ratio).toBeCloseTo(0.3, 5);
    expect(segments.find((s) => s.coreId === 'custom')?.ratio).toBeCloseTo(0.2, 5);
  });
});
