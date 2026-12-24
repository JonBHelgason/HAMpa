import { describe, expect, it } from 'vitest';
import type { QuickMoodEntry, ThoughtRecord } from '../db/schema';
import {
  computeDistortionPatterns,
  computeReappraisalComparison,
  computeTagPatterns,
  computeTopEmotions,
  computeWeeklyCounts,
  filterByTimeRange,
} from '../domain/patterns';

const SAMPLE_RECORDS: ThoughtRecord[] = [
  {
    id: 'r1',
    dateKey: '2026-11-25',
    createdAt: '2026-11-25T09:00:00.000Z',
    updatedAt: '2026-11-25T09:30:00.000Z',
    status: 'completed',
    reappraisalSkipped: false,
    situation: { description: 'Verkefnaskil', tags: ['Vinna', 'Álag'] },
    emotions: [
      {
        id: 'e1',
        emotionId: 'otti.kvidi.ahyggjur',
        intensityBefore: 8,
        intensityAfter: 4,
      },
    ],
    thoughts: [{ id: 't1', text: 'Ég næ þessu ekki', groupId: 'g1' }],
    thoughtGroups: [
      {
        id: 'g1',
        beliefBefore: 90,
        beliefAfter: 40,
        distortionIds: ['hamfarahugsun', 'spadomar'],
        promptAnswers: {},
        balancedThought: 'Ég tek eitt skref í einu.',
      },
    ],
  },
  {
    id: 'r2',
    dateKey: '2026-11-10',
    createdAt: '2026-11-10T14:00:00.000Z',
    updatedAt: '2026-11-10T14:30:00.000Z',
    status: 'completed',
    reappraisalSkipped: false,
    situation: { description: 'Fundur', tags: ['Vinna'] },
    emotions: [
      {
        id: 'e2',
        emotionId: 'otti.kvidi.ahyggjur',
        intensityBefore: 6,
        intensityAfter: 3,
      },
    ],
    thoughts: [{ id: 't2', text: 'Þeim fannst ég lélegur', groupId: 'g2' }],
    thoughtGroups: [
      {
        id: 'g2',
        beliefBefore: 70,
        beliefAfter: 30,
        distortionIds: ['hugsanalesning', 'hamfarahugsun'],
        promptAnswers: {},
        balancedThought: 'Ég veit ekki hvað þau hugsa.',
      },
    ],
  },
  {
    id: 'r3',
    dateKey: '2026-10-01',
    createdAt: '2026-10-01T14:00:00.000Z',
    updatedAt: '2026-10-01T14:30:00.000Z',
    status: 'completed',
    reappraisalSkipped: true,
    situation: { description: 'Eldri atburður', tags: ['Svefn'] },
    emotions: [
      {
        id: 'e3',
        emotionId: 'depurd.throttleysi',
        intensityBefore: 7,
        intensityAfter: 7,
      },
    ],
    thoughts: [{ id: 't3', text: 'Þreyttur', groupId: 'g3' }],
    thoughtGroups: [
      {
        id: 'g3',
        beliefBefore: 80,
        beliefAfter: 80,
        distortionIds: [],
        promptAnswers: {},
        balancedThought: '',
      },
    ],
  },
];

describe('patterns domain logic', () => {
  it('filters records by 7d, 30d, and all', () => {
    const now = new Date(2026, 10, 25, 12, 0, 0);
    expect(filterByTimeRange(SAMPLE_RECORDS, '7d', now)).toHaveLength(1);
    expect(filterByTimeRange(SAMPLE_RECORDS, '30d', now)).toHaveLength(2);
    expect(filterByTimeRange(SAMPLE_RECORDS, 'all', now)).toHaveLength(3);
  });

  it('aggregates tag frequencies and accompanying emotions on 1-10 scale', () => {
    const tags = computeTagPatterns(SAMPLE_RECORDS);
    expect(tags[0].tag).toBe('Vinna');
    expect(tags[0].count).toBe(2);
    expect(tags[0].topEmotions[0]).toMatchObject({
      emotionId: 'otti.kvidi.ahyggjur',
      count: 2,
      avgIntensity: 7,
    });
  });

  it('ranks cognitive distortions and computes before/after reappraisal averages', () => {
    const distortions = computeDistortionPatterns(SAMPLE_RECORDS);
    expect(distortions[0]).toMatchObject({
      distortionId: 'hamfarahugsun',
      count: 2,
      percentage: 50,
    });

    const comparison = computeReappraisalComparison(SAMPLE_RECORDS);
    expect(comparison.beliefCount).toBe(2);
    expect(comparison.avgBeliefBefore).toBe(80);
    expect(comparison.avgBeliefAfter).toBe(35);
    expect(comparison.beliefDelta).toBe(-45);
    expect(comparison.beliefImprovedPct).toBe(100);

    expect(comparison.emotionCount).toBe(2);
    expect(comparison.avgEmotionBefore).toBe(7);
    expect(comparison.avgEmotionAfter).toBe(3.5);
    expect(comparison.emotionDelta).toBe(-3.5);
  });

  it('computes 8-week activity counts and top emotions including Mood Meter and custom words', () => {
    const moods: QuickMoodEntry[] = [
      {
        id: 'm1',
        dateKey: '2026-11-25',
        createdAt: '2026-11-25T18:00:00.000Z',
        updatedAt: '2026-11-25T18:00:00.000Z',
        emotions: [
          { id: 'me1', emotionId: 'quad.rautt.pirringur', intensity: 6 },
          { id: 'me2', emotionId: 'custom:Tómleiki', intensity: 8 },
        ],
        note: '',
      },
    ];

    const now = new Date(2026, 10, 25, 12, 0, 0);
    const weeks = computeWeeklyCounts(SAMPLE_RECORDS, moods, now, 8);
    expect(weeks).toHaveLength(8);
    expect(weeks[7]).toMatchObject({ thoughtsCount: 1, moodsCount: 1, total: 2 });

    const top = computeTopEmotions(SAMPLE_RECORDS, moods, 10);
    expect(top[0]).toMatchObject({
      emotionId: 'otti.kvidi.ahyggjur',
      count: 2,
      avgIntensity: 7,
    });
    expect(top.some((e) => e.emotionId === 'quad.rautt.pirringur' && e.label === 'Pirringur')).toBe(true);
    expect(top.some((e) => e.emotionId === 'custom:Tómleiki' && e.label === 'Tómleiki')).toBe(true);
  });
});
