import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  exportBackup,
  parseAndValidateBackup,
  restoreBackup,
} from '../db/backup';
import { createDefaultSettings, HampaDB } from '../db/db';
import type { DiaryEntry, HampaBackupV1, ThoughtRecord } from '../db/schema';
import { getDistortionById } from '../data/distortions';
import { getEmotionById } from '../data/emotionWheel';

describe('backup and restore', () => {
  let testDb: HampaDB;

  beforeEach(async () => {
    testDb = new HampaDB(`hampa-test-${Math.random()}`);
    await testDb.open();
  });

  it('rejects invalid JSON or non-HAMpa backup payloads', () => {
    const badJson = parseAndValidateBackup('{not json');
    expect(badJson.ok).toBe(false);

    const wrongApp = parseAndValidateBackup(
      JSON.stringify({ app: 'Other', schemaVersion: 1, data: {} }),
    );
    expect(wrongApp.ok).toBe(false);
  });

  it('exports, merges without losing morning/evening halves, and replaces cleanly', async () => {
    const localThought: ThoughtRecord = {
      id: 't1',
      dateKey: '2026-11-25',
      createdAt: '2026-11-25T09:00:00.000Z',
      updatedAt: '2026-11-25T10:00:00.000Z',
      status: 'completed',
      situation: { description: 'Local version', tags: ['Vinna'] },
      emotions: [],
      thoughts: [],
      thoughtGroups: [],
    };
    const localDiary: DiaryEntry = {
      dateKey: '2026-11-25',
      updatedAt: '2026-11-25T08:00:00.000Z',
      morning: { sleepHours: 7.5, sleepQuality: 4 },
    };

    await testDb.thoughtRecords.put(localThought);
    await testDb.diaryEntries.put(localDiary);
    await testDb.settings.put({
      ...createDefaultSettings(),
      theme: 'dark',
      customTags: ['Kaffihús'],
    });

    const incomingBackup: HampaBackupV1 = {
      app: 'HAMpa',
      schemaVersion: 1,
      exportedAt: '2026-11-25T20:00:00.000Z',
      data: {
        thoughtRecords: [
          {
            ...localThought,
            updatedAt: '2026-11-25T09:30:00.000Z', // older than local
            situation: { description: 'Older incoming', tags: [] },
          },
          {
            ...localThought,
            id: 't2',
            updatedAt: '2026-11-25T12:00:00.000Z',
            situation: { description: 'New incoming', tags: ['Svefn'] },
          },
        ],
        quickMoods: [],
        diaryEntries: [
          {
            dateKey: '2026-11-25',
            updatedAt: '2026-11-25T21:00:00.000Z',
            evening: { mood: 4, steps: 6400, habits: [] },
          },
        ],
        settings: {
          ...createDefaultSettings(),
          theme: 'light',
          customTags: ['Próf'],
        },
      },
    };

    const parsed = parseAndValidateBackup(JSON.stringify(incomingBackup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Test merge
    await restoreBackup(testDb, parsed.backup, 'merge');
    const mergedThoughts = await testDb.thoughtRecords.toArray();
    expect(mergedThoughts).toHaveLength(2);
    expect(mergedThoughts.find((t) => t.id === 't1')?.situation.description).toBe(
      'Local version',
    );
    const mergedDiary = await testDb.diaryEntries.get('2026-11-25');
    expect(mergedDiary?.morning?.sleepHours).toBe(7.5);
    expect(mergedDiary?.evening?.steps).toBe(6400);

    const mergedSettings = await testDb.settings.get('main');
    expect(mergedSettings?.theme).toBe('dark'); // kept local theme on merge
    expect(mergedSettings?.customTags).toContain('Kaffihús');
    expect(mergedSettings?.customTags).toContain('Próf');

    // Test export roundtrip + replace
    const exported = await exportBackup(testDb);
    expect(exported.data.thoughtRecords).toHaveLength(2);

    await restoreBackup(testDb, parsed.backup, 'replace');
    const replacedThoughts = await testDb.thoughtRecords.toArray();
    expect(replacedThoughts).toHaveLength(2);
    expect(replacedThoughts.find((t) => t.id === 't1')?.situation.description).toBe(
      'Older incoming',
    );
    const replacedSettings = await testDb.settings.get('main');
    expect(replacedSettings?.theme).toBe('light');
  });

  it('converts legacy hugsanaskra v2 backups cleanly and merges idempotently', async () => {
    const legacyPayload = {
      app: 'hugsanaskra',
      version: 2,
      exported: '2026-11-25T23:00:00.000Z',
      records: [
        {
          id: 'leg-comp',
          time: '2026-10-12T16:57',
          situations: [
            {
              id: 's1',
              title: 'Vinnufundur',
              desc: 'Kynning gekk hægt',
              tags: {
                tema: ['Kynning'],
                folk: ['Samstarfsfólk'],
                stadur: ['Skrifstofa'],
              },
            },
          ],
          emotions: [
            { w: 'Skömm', s: 6, s2: 2 },
            { w: 'Minnimáttarkennd', s: 5, s2: 1 },
          ],
          thoughts: [
            {
              id: 'th-lead',
              text: 'Þetta var allt í klessu',
              belief1: 75,
              belief2: 20,
              errors: [
                'Ósanngjarn samanburður',
                'Ýkjun og smættun',
                'Hrakspá',
                'Afskrifum hið jákvæða',
                'Óraunsæ boð og bönn',
                'Uppnefni',
                'Neikvæð rörsýn',
                'Alhæfingar',
                'Allt eða ekkert',
                'Hugsunarlestur',
                'Tilfinningarök',
              ],
              q1: 'Rök gegn þessu',
              q2: 'Raunsærri hugsun',
              lead: '',
              emos: ['Skömm'],
            },
            {
              id: 'th-follow',
              text: 'Enginn hlustaði',
              belief1: null,
              belief2: null,
              errors: [],
              q1: '',
              q2: '',
              lead: 'th-lead',
              emos: [],
            },
          ],
          ci: false,
          lokid: true,
        },
        {
          id: 'leg-inc',
          time: '2026-11-20T09:38',
          situations: [
            {
              id: 's2',
              title: 'Morgunstund',
              desc: 'Morgunstund',
              tags: { tema: ['Svefn'], folk: [], stadur: [] },
            },
          ],
          emotions: [{ w: 'Vonbrigði', s: 7 }],
          thoughts: [
            {
              id: 'th-inc',
              text: 'Ég er of þreyttur',
              belief1: null,
              belief2: null,
              errors: [],
              q1: '',
              q2: '',
              lead: '',
              emos: [],
            },
          ],
          ci: false,
          lokid: false,
        },
        {
          id: 'leg-ci',
          time: '2026-11-08T18:31',
          situations: [],
          emotions: [{ w: 'Áhugaleysi', s: 7, s2: null }],
          thoughts: [],
          ci: true,
          lokid: false,
        },
      ],
      customTags: {
        stadur: ['Skrifstofa'],
        folk: ['Samstarfsfólk'],
        tema: ['Kynning', 'Vinna'],
      },
      hiddenTags: {
        tema: ['Heimili'],
      },
      diary: {
        '2026-11-10': {
          sleepFrom: '23:30',
          sleepTo: '07:00',
          sleepQ: 4,
          energy: 3,
          moodAm: 4,
          mood: 5,
          steps: 7200,
          eat: 'Hafragrautur og lax',
          grat: 'Góður göngutúr',
          pos: 'já',
        },
      },
    };

    const parsed = parseAndValidateBackup(JSON.stringify(legacyPayload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.summary.sourceLabel).toBe('Gamla forritið (hugsanaskra)');
    expect(parsed.summary.thoughtRecordsCount).toBe(2);
    expect(parsed.summary.quickMoodsCount).toBe(1);
    expect(parsed.summary.diaryEntriesCount).toBe(1);

    const comp = parsed.backup.data.thoughtRecords.find((r) => r.id === 'leg-comp');
    expect(comp?.status).toBe('completed');
    expect(comp?.situation.title).toBe('Vinnufundur');
    expect(comp?.situation.description).toBe('Kynning gekk hægt');
    expect(comp?.situation.tags).toEqual(['Kynning', 'Samstarfsfólk', 'Skrifstofa']);
    expect(comp?.situation.tagGroups).toEqual({
      tema: ['Kynning'],
      folk: ['Samstarfsfólk'],
      stadur: ['Skrifstofa'],
    });
    // Kept on 1-10 scale; Minnimáttarkennd disambiguated to skomm because Skömm is in same record
    expect(comp?.emotions[0].intensityBefore).toBe(6);
    expect(comp?.emotions[0].intensityAfter).toBe(2);
    expect(comp?.emotions[1].emotionId).toBe('skomm.nidurlaeging.minnimattarkennd');
    // All emotions and distortions resolve cleanly
    for (const em of comp?.emotions ?? []) {
      expect(getEmotionById(em.emotionId)).toBeDefined();
    }
    expect(comp?.thoughtGroups).toHaveLength(1);
    expect(comp?.thoughts).toHaveLength(2);
    expect(comp?.thoughts[0].groupId).toBe(comp?.thoughts[1].groupId);
    expect(comp?.thoughts[0].linkedEmotionId).toBe(comp?.emotions[0].id);
    expect(comp?.thoughtGroups[0].promptAnswers.efa).toBe('Rök gegn þessu');
    expect(comp?.thoughtGroups[0].balancedThought).toBe('Raunsærri hugsun');
    for (const dId of comp?.thoughtGroups[0].distortionIds ?? []) {
      expect(getDistortionById(dId)).toBeDefined();
    }

    const inc = parsed.backup.data.thoughtRecords.find((r) => r.id === 'leg-inc');
    expect(inc?.status).toBe('incomplete');
    expect(inc?.situation.title).toBe('Morgunstund');
    expect(inc?.situation.description).toBe('Morgunstund');
    expect(inc?.emotions[0].emotionId).toBe('reidi.vonbrigdi');

    const ci = parsed.backup.data.quickMoods[0];
    expect(ci.id).toBe('leg-ci');
    expect(ci.emotions[0].emotionId).toBe('depurd.leidi.ahugaleysi');
    expect(ci.emotions[0].intensity).toBe(7);

    const diary = parsed.backup.data.diaryEntries[0];
    expect(diary.dateKey).toBe('2026-11-10');
    expect(diary.morning?.sleepHours).toBe(7.5);
    expect(diary.morning?.sleepQuality).toBe(4);
    expect(diary.evening?.steps).toBe(7200);
    expect(diary.evening?.habits[0]).toMatchObject({ answer: true });

    // Custom tags exclude defaults like 'Vinna'; hidden default tags capture 'Heimili'
    expect(parsed.backup.data.settings.customTags).toContain('Kynning');
    expect(parsed.backup.data.settings.customTags).not.toContain('Vinna');
    expect(parsed.backup.data.settings.hiddenDefaultTags).toContain('Heimili');

    // Merge twice is idempotent
    await restoreBackup(testDb, parsed.backup, 'merge');
    await restoreBackup(testDb, parsed.backup, 'merge');
    expect(await testDb.thoughtRecords.count()).toBe(2);
    expect(await testDb.quickMoods.count()).toBe(1);
    expect(await testDb.diaryEntries.count()).toBe(1);
  });

  it('strips github token on export, preserves local github token on merge/replace, and normalizes 0-100 to 1-10', async () => {
    await testDb.settings.put({
      ...createDefaultSettings(),
      github: {
        owner: 'JonBHelgason',
        repo: 'heilsugogn',
        branch: 'main',
        token: 'local-pat-secret',
        autoSync: true,
      },
    });
    await testDb.thoughtRecords.put({
      id: 'pct-rec',
      dateKey: '2026-12-20',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
      status: 'completed',
      situation: { description: 'Eldri prósentuskali', tags: [] },
      emotions: [
        {
          id: 'e1',
          emotionId: 'otti.kvidi',
          intensityBefore: 80,
          intensityAfter: 30,
        },
      ],
      thoughts: [],
      thoughtGroups: [],
    });

    const exported = await exportBackup(testDb);
    expect(exported.schemaVersion).toBe(2);
    expect(exported.data.settings.github).toBeUndefined();
    expect(exported.data.thoughtRecords[0].emotions[0].intensityBefore).toBe(8);
    expect(exported.data.thoughtRecords[0].emotions[0].intensityAfter).toBe(3);

    const v1Payload = JSON.stringify({
      ...exported,
      schemaVersion: 1,
      data: {
        ...exported.data,
        thoughtRecords: [
          {
            ...exported.data.thoughtRecords[0],
            emotions: [
              { id: 'e1', emotionId: 'otti.kvidi', intensityBefore: 80 },
            ],
          },
        ],
      },
    });
    const parsedV1 = parseAndValidateBackup(v1Payload);
    expect(parsedV1.ok).toBe(true);
    if (!parsedV1.ok) return;
    expect(parsedV1.backup.data.thoughtRecords[0].emotions[0].intensityBefore).toBe(8);

    await restoreBackup(testDb, parsedV1.backup, 'merge');
    expect((await testDb.settings.get('main'))?.github?.token).toBe('local-pat-secret');

    await restoreBackup(testDb, parsedV1.backup, 'replace');
    expect((await testDb.settings.get('main'))?.github?.token).toBe('local-pat-secret');
  });

  it('normalizes missing QuickMood note and updatedAt fields on import', () => {
    const payload = {
      app: 'HAMpa',
      schemaVersion: 2,
      exportedAt: '2026-12-25T10:00:00.000Z',
      data: {
        thoughtRecords: [],
        quickMoods: [
          {
            id: 'qm-minimal',
            dateKey: '2026-12-25',
            createdAt: '2026-12-25T09:00:00.000Z',
            emotions: [{ id: 'e1', emotionId: 'hamingja.ro', intensity: 5 }],
          },
        ],
        diaryEntries: [],
        settings: createDefaultSettings(),
      },
    };
    const parsed = parseAndValidateBackup(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.data.quickMoods[0]).toMatchObject({
      id: 'qm-minimal',
      updatedAt: '2026-12-25T09:00:00.000Z',
    });
    expect(parsed.backup.data.quickMoods[0]?.note).toBe('');
  });

  it('scales schemaVersion 1 percentage intensities (60% -> 6, 10% -> 1)', () => {
    const v1Payload = {
      app: 'HAMpa',
      schemaVersion: 1,
      exportedAt: '2026-12-20T10:00:00.000Z',
      data: {
        thoughtRecords: [
          {
            id: 'v1-scale',
            dateKey: '2026-12-20',
            createdAt: '2026-12-20T10:00:00.000Z',
            updatedAt: '2026-12-20T10:00:00.000Z',
            status: 'completed',
            situation: { description: 'Próf', tags: [] },
            emotions: [
              {
                id: 'e1',
                emotionId: 'otti.kvidi',
                intensityBefore: 60,
                intensityAfter: 10,
              },
            ],
            thoughts: [],
            thoughtGroups: [],
          },
        ],
        quickMoods: [
          {
            id: 'qm-v1',
            dateKey: '2026-12-20',
            createdAt: '2026-12-20T11:00:00.000Z',
            updatedAt: '2026-12-20T11:00:00.000Z',
            emotions: [{ id: 'me1', emotionId: 'hamingja.ro', intensity: 10 }],
          },
        ],
        diaryEntries: [],
        settings: createDefaultSettings(),
      },
    };
    const parsed = parseAndValidateBackup(JSON.stringify(v1Payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.data.thoughtRecords[0]?.emotions[0]?.intensityBefore).toBe(6);
    expect(parsed.backup.data.thoughtRecords[0]?.emotions[0]?.intensityAfter).toBe(1);
    expect(parsed.backup.data.quickMoods[0]?.emotions[0]?.intensity).toBe(1);
  });

  it('prefers newer updatedAt settings snapshot so deleted custom tags and habits stay deleted', async () => {
    await testDb.settings.put({
      ...createDefaultSettings(),
      theme: 'dark',
      updatedAt: '2026-12-25T12:00:00.000Z',
      customTags: ['Eftir'],
      eveningHabits: [{ id: 'h-keep', label: 'Göngutúr', active: true }],
    });

    const olderRemoteBackup: HampaBackupV1 = {
      app: 'HAMpa',
      schemaVersion: 2,
      exportedAt: '2026-12-25T10:00:00.000Z',
      data: {
        thoughtRecords: [],
        quickMoods: [],
        diaryEntries: [],
        settings: {
          ...createDefaultSettings(),
          theme: 'light',
          updatedAt: '2026-12-25T08:00:00.000Z',
          customTags: ['Eftir', 'Eytt merki'],
          eveningHabits: [
            { id: 'h-keep', label: 'Göngutúr', active: true },
            { id: 'h-deleted', label: 'Eydd venja', active: true },
          ],
        },
      },
    };

    await restoreBackup(testDb, olderRemoteBackup, 'merge');
    const merged = await testDb.settings.get('main');
    expect(merged?.theme).toBe('dark');
    expect(merged?.customTags).toEqual(['Eftir']);
    expect(merged?.eveningHabits.map((h) => h.id)).toEqual(['h-keep']);
  });
});
