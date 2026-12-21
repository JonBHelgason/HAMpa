import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, HampaDB } from '../db/db';
import type { DiaryEntry, QuickMoodEntry, ThoughtRecord } from '../db/schema';
import { buildHeilsugognPayload, syncToHeilsugogn } from '../db/sync';

describe('Heilsugögn cloud sync', () => {
  let testDb: HampaDB;

  beforeEach(async () => {
    testDb = new HampaDB(`hampa-sync-test-${Math.random()}`);
    await testDb.open();
  });

  it('builds structured feed rows and daily summaries with Icelandic labels and strips sync token from backup', async () => {
    await testDb.settings.put({
      ...createDefaultSettings(),
      sync: {
        endpointUrl: 'https://script.google.com/macros/s/demo/exec',
        syncToken: 'super-secret-token',
        autoSync: true,
      },
    });

    const diary: DiaryEntry = {
      dateKey: '2026-12-21',
      updatedAt: '2026-12-21T21:15:00.000Z',
      morning: { energy: 3, mood: 2, gratitude: 'Rólegur morgunn' },
      evening: {
        mood: 3,
        interest: 2,
        eveningPhone: 'mikid',
        eveningEating: 'midlungs',
        foodAndDrink: 'Kjúklingur og vatn',
        habits: [
          { habitId: 'habit-lyf-dvit', label: 'Lyf og D-vítamín', answer: true },
        ],
      },
    };

    const mood: QuickMoodEntry = {
      id: 'm1',
      dateKey: '2026-12-21',
      createdAt: '2026-12-21T14:00:00.000Z',
      updatedAt: '2026-12-21T14:00:00.000Z',
      emotions: [{ id: 'e1', emotionId: 'depurd.leidi.ahugaleysi', intensity: 70 }],
      note: 'Þreyttur eftir hádegi',
    };

    const thought: ThoughtRecord = {
      id: 't1',
      dateKey: '2026-12-21',
      createdAt: '2026-12-21T18:00:00.000Z',
      updatedAt: '2026-12-21T18:10:00.000Z',
      status: 'completed',
      situation: { description: 'Sáttur með göngutúr', tags: ['Heilsa'] },
      emotions: [],
      thoughts: [],
      thoughtGroups: [
        {
          id: 'g1',
          beliefBefore: 70,
          beliefAfter: 30,
          distortionIds: [],
          promptAnswers: {},
          balancedThought: 'Lítil skref skipta máli',
        },
      ],
    };

    await testDb.diaryEntries.put(diary);
    await testDb.quickMoods.put(mood);
    await testDb.thoughtRecords.put(thought);

    const payload = await buildHeilsugognPayload(testDb, 'super-secret-token');

    expect(payload.token).toBe('super-secret-token');
    expect(payload.backup.data.settings.sync).toBeUndefined();
    expect(payload.feedRows).toHaveLength(3);
    expect(payload.feedRows.find((r) => r.hampaId === 'mood:m1')?.emotions).toContain(
      'Áhugaleysi (70%)',
    );

    expect(payload.dailySummaries).toHaveLength(1);
    const day = payload.dailySummaries[0];
    expect(day.dateKey).toBe('2026-12-21');
    expect(day.morningMood).toBe(2);
    expect(day.morningEnergy).toBe(3);
    expect(day.eveningMood).toBe(3);
    expect(day.interest).toBe(2);
    expect(day.medsAndVitD).toBe('Já');
    expect(day.eveningPhone).toBe('Mikið');
    expect(day.eveningEating).toBe('Miðlungs');
    expect(day.thoughtRecordCount).toBe(1);
    expect(day.hampaEmotionsAndNotes).toContain('Áhugaleysi (70%)');
  });

  it('posts to Apps Script endpoint and records lastSyncedAt on success', async () => {
    await testDb.settings.put({
      ...createDefaultSettings(),
      sync: {
        endpointUrl: 'https://script.google.com/macros/s/demo/exec',
        syncToken: 'my-token',
        autoSync: true,
      },
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ ok: true, syncedAt: '2026-12-21T21:30:00.000Z' }),
    }) as unknown as typeof fetch;

    const result = await syncToHeilsugogn(testDb, mockFetch);
    expect(result.ok).toBe(true);
    expect(result.syncedAt).toBe('2026-12-21T21:30:00.000Z');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const updated = await testDb.settings.get('main');
    expect(updated?.sync?.lastSyncedAt).toBe('2026-12-21T21:30:00.000Z');
    expect(updated?.sync?.lastSyncError).toBeUndefined();
  });

  it('records error cleanly when remote endpoint rejects token', async () => {
    await testDb.settings.put({
      ...createDefaultSettings(),
      sync: {
        endpointUrl: 'https://script.google.com/macros/s/demo/exec',
        syncToken: 'wrong',
        autoSync: true,
      },
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ ok: false, error: 'Rangur samstillingarlykill' }),
    }) as unknown as typeof fetch;

    const result = await syncToHeilsugogn(testDb, mockFetch);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Rangur');

    const updated = await testDb.settings.get('main');
    expect(updated?.sync?.lastSyncError).toContain('Rangur');
  });
});
