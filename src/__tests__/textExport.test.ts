import { describe, expect, it } from 'vitest';
import type { DiaryEntry, QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { buildTextExport } from '../domain/textExport';

describe('textExport', () => {
  it('filters by date range, formats 1-10 emotions, and includes optional health summary', () => {
    const thoughts: ThoughtRecord[] = [
      {
        id: 't-in',
        dateKey: '2026-12-23',
        createdAt: '2026-12-23T09:30:00.000Z',
        updatedAt: '2026-12-23T09:45:00.000Z',
        status: 'completed',
        situation: {
          title: 'Verkefnaskil',
          description: 'Mikið álag í morgunsárið',
          tags: ['Vinna', 'Álag'],
        },
        emotions: [
          {
            id: 'e1',
            emotionId: 'skomm.sektarkennd.samviskubit',
            intensityBefore: 9,
            intensityAfter: 5,
          },
        ],
        thoughts: [{ id: 'th1', text: 'Ég ætti að gera meira', groupId: 'g1' }],
        thoughtGroups: [
          {
            id: 'g1',
            beliefBefore: 80,
            beliefAfter: 40,
            distortionIds: ['aetti-reglur'],
            promptAnswers: { efa: 'Ég geri mitt besta.' },
            balancedThought: 'Ég geri það sem orkan leyfir.',
          },
        ],
      },
      {
        id: 't-out',
        dateKey: '2026-11-01',
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
        status: 'draft',
        situation: { description: 'Utan tímabils', tags: [] },
        emotions: [],
        thoughts: [],
        thoughtGroups: [],
      },
    ];

    const moods: QuickMoodEntry[] = [
      {
        id: 'm-in',
        dateKey: '2026-12-24',
        createdAt: '2026-12-24T12:00:00.000Z',
        updatedAt: '2026-12-24T12:00:00.000Z',
        emotions: [{ id: 'me1', emotionId: 'custom:Tómleiki', intensity: 6 }],
        note: 'Rólegur dagur',
      },
    ];

    const diary: DiaryEntry[] = [
      {
        dateKey: '2026-12-23',
        updatedAt: '2026-12-23T21:00:00.000Z',
        morning: { energy: 3, mood: 3 },
        evening: {
          mood: 4,
          interest: 3,
          eveningPhone: 'litid',
          eveningEating: 'midlungs',
          habits: [{ habitId: 'h1', label: 'Útivera', answer: true }],
        },
      },
    ];

    const txt = buildTextExport({
      fromDateKey: '2026-12-20',
      toDateKey: '2026-12-24',
      thoughtRecords: thoughts,
      quickMoods: moods,
      diaryEntries: diary,
      includeHealthSummary: true,
      garmin: {
        '2026-12-22': { sleep_hrs: 7.0, sleep_score: 75, steps: 5000, hrv_ms: 55 },
        '2026-12-23': { sleep_hrs: 8.0, sleep_score: 81, steps: 6000, hrv_ms: 61 },
      },
      weights: [
        { id: 'w1', dateKey: '2026-12-20', kg: 82.0, source: 'manual' },
        { id: 'w2', dateKey: '2026-12-24', kg: 81.2, source: 'manual' },
      ],
    });

    expect(txt).toContain('Verkefnaskil');
    expect(txt).toContain('Samviskubit (9/10 → 5/10)');
    expect(txt).toContain('Tómleiki (6/10)');
    expect(txt).toContain('HEILSUYFIRLIT');
    expect(txt).toContain('82 kg (2026-12-20) → 81.2 kg (2026-12-24) [-0.8 kg]');
    expect(txt).toContain('Meðalsvefn: 7.5 klst.');
    expect(txt).not.toContain('Utan tímabils');
  });

  it('deduplicates identical ljos and balancedThought and falls back to legacy rok', () => {
    const thoughts: ThoughtRecord[] = [
      {
        id: 't-dup',
        dateKey: '2026-12-24',
        createdAt: '2026-12-24T10:00:00.000Z',
        updatedAt: '2026-12-24T10:00:00.000Z',
        status: 'completed',
        situation: { description: 'Sama svar', tags: [] },
        emotions: [],
        thoughts: [{ id: 'th1', text: 'Sjálfvirk hugsun', groupId: 'g1' }],
        thoughtGroups: [
          {
            id: 'g1',
            beliefBefore: 70,
            beliefAfter: 30,
            distortionIds: [],
            promptAnswers: {
              rok: 'Eldra rök-svar',
              ljos: 'Raunsærri mynd',
            },
            balancedThought: 'Raunsærri mynd',
          },
        ],
      },
    ];

    const txt = buildTextExport({
      fromDateKey: '2026-12-20',
      toDateKey: '2026-12-25',
      thoughtRecords: thoughts,
      quickMoods: [],
      diaryEntries: [],
      includeHealthSummary: false,
    });

    expect(txt).toContain('Eldra rök-svar');
    const occurrences = txt.match(/Raunsærri mynd/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(txt).not.toContain('Annað ljós / jafnvægari hugsun:');
  });
});
