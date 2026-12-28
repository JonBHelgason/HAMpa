import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, HampaDB, recordDeletion } from '../db/db';
import {
  base64ToUtf8,
  getGitHubFile,
  GitHubApiError,
  parseHealthManagerProCsv,
  parseLocaleNumber,
  pullAllHealthData,
  pushHampaData,
  pushHealthConfig,
  pushStoryMarkdown,
  pushWeights,
  utf8ToBase64,
} from '../db/githubSync';
import type { RemoteHealthConfig, ThoughtRecord } from '../db/schema';

describe('githubSync', () => {
  let testDb: HampaDB;

  beforeEach(async () => {
    testDb = new HampaDB(`hampa-gh-test-${Math.random()}`);
    await testDb.open();
    await testDb.settings.put({
      ...createDefaultSettings(),
      github: {
        owner: 'JonBHelgason',
        repo: 'heilsugogn',
        branch: 'main',
        token: 'ghp_secret_test_token',
        autoSync: true,
      },
    });
  });

  it('round-trips UTF-8 Icelandic characters via base64', () => {
    const sample = 'ÁÉÍÓÚÝÞÆÖ áéíóúýþæöð — Saga mín og líðan 7/10';
    expect(base64ToUtf8(utf8ToBase64(sample))).toBe(sample);
  });

  it('parses Beurer HealthManager Pro CSV with BOM, headers, sorting, and deduping', () => {
    const csv = [
      '\uFEFFUser details',
      'Gender Male',
      'Height 180 cm',
      '',
      'Weight',
      'Date;Time;kg;BMI;Body fat;Water;Muscles;Bone;Soft Lean Mass;Comment',
      '03/11/2026;07:17;88.4;27.3;22.4;52.4;38.5;14.0;-3,100.4;',
      '30/10/2026;07:03;89,2;27.5;22.8;51.9;38.1;14.2;-3,150.6;',
      '03/11/2026;07:17;88.4;27.3;22.4;52.4;38.5;14.0;-3,100.4;', // duplicate
      '01/01/2026;08:00;10.0;3.0;10;50;30;3;;', // invalid weight filtered
    ].join('\r\n');

    const entries = parseHealthManagerProCsv(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      id: 'beurer-2026-10-30-0703',
      dateKey: '2026-10-30',
      time: '07:03',
      kg: 89.2,
      source: 'beurer',
      bmi: 27.5,
      bodyFat: 22.8,
      water: 51.9,
      muscle: 38.1,
      bone: 14.2,
    });
    expect(entries[1]).toMatchObject({
      id: 'beurer-2026-11-03-0717',
      dateKey: '2026-11-03',
      kg: 88.4,
    });
  });

  it('pulls garmin, weights, summaries, config, and storyMarkdown into healthCache', async () => {
    const fileMap: Record<string, { sha: string; content: string }> = {
      'data/garmin.json': {
        sha: 'sha-garmin',
        content: JSON.stringify({
          '2026-12-24': { sleep_hrs: 6.25, sleep_score: 65, steps: 241, hrv_ms: 60 },
        }),
      },
      'data/weights.json': {
        sha: 'sha-weights',
        content: JSON.stringify([
          { id: 'w1', dateKey: '2026-11-03', kg: 88.4, source: 'beurer' },
        ]),
      },
      'data/summaries.json': {
        sha: 'sha-summaries',
        content: JSON.stringify([
          {
            id: '2026-12-24-morning',
            dateKey: '2026-12-24',
            type: 'morning',
            createdAt: '2026-12-24T09:00:00Z',
            headline: 'Góðan daginn',
          },
        ]),
      },
      'data/config.json': {
        sha: 'sha-config',
        content: JSON.stringify({
          email: {
            recipient: 'user@example.com',
            morningEnabled: true,
            eveningEnabled: false,
            morningTime: '09:00',
            eveningTime: '20:00',
            timezone: 'Atlantic/Reykjavik',
          },
          milestones: [{ dateKey: '2026-12-08', label: 'Lyf', type: 'medication' }],
        }),
      },
      'docs/saga-min.md': {
        sha: 'sha-story-1',
        content: '# Saga mín\n\nStutt saga með íslenskum stöfum.',
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const match = Object.entries(fileMap).find(([p]) =>
        url.includes(`/contents/${p.split('/').map(encodeURIComponent).join('/')}`),
      );
      if (!match) {
        return new Response('Not found', { status: 404 });
      }
      const [, data] = match;
      const headers = new Headers(init?.headers);
      if (headers.get('Accept')?.includes('application/vnd.github.raw+json')) {
        return new Response(data.content, {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      return new Response(
        JSON.stringify({
          sha: data.sha,
          content: utf8ToBase64(data.content),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const cache = await pullAllHealthData(testDb, mockFetch);
    expect(cache.garmin['2026-12-24']?.sleep_hrs).toBe(6.25);
    expect(cache.weights).toHaveLength(1);
    expect(cache.summaries[0]?.headline).toBe('Góðan daginn');
    expect(cache.config?.email.eveningEnabled).toBe(false);
    expect(cache.storyMarkdown).toContain('íslenskum stöfum');
    expect(cache.storySha).toBe('sha-story-1');

    const stored = await testDb.healthCache.get('main');
    expect(stored?.storySha).toBe('sha-story-1');
  });

  it('pushes merged hampa.json without github token and retries once on 409', async () => {
    const localRecord: ThoughtRecord = {
      id: 'local-1',
      dateKey: '2026-12-24',
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:05:00.000Z',
      status: 'draft',
      situation: { title: 'Heima', description: 'Rólegur morgunn', tags: ['Hvíld'] },
      emotions: [{ id: 'em-1', emotionId: 'hamingja.ro', intensityBefore: 7 }],
      thoughts: [],
      thoughtGroups: [],
    };
    await testDb.thoughtRecords.put(localRecord);

    const remoteBackup = {
      app: 'HAMpa',
      schemaVersion: 2,
      exportedAt: '2026-12-24T09:00:00.000Z',
      data: {
        thoughtRecords: [
          {
            ...localRecord,
            id: 'remote-1',
            situation: { description: 'Eldri færsla', tags: [] },
          },
        ],
        quickMoods: [],
        diaryEntries: [],
        settings: createDefaultSettings(),
      },
    };

    let putAttempts = 0;
    const uploadedBodies: Array<Record<string, unknown>> = [];

    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'GET') {
          return new Response(
            JSON.stringify({
              sha: putAttempts === 0 ? 'sha-v1' : 'sha-v2',
              content: utf8ToBase64(JSON.stringify(remoteBackup)),
            }),
            { status: 200 },
          );
        }
        putAttempts += 1;
        uploadedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        if (putAttempts === 1) {
          return new Response('Conflict', { status: 409 });
        }
        return new Response(
          JSON.stringify({ content: { sha: 'sha-v3' } }),
          { status: 200 },
        );
      },
    ) as unknown as typeof fetch;

    const res = await pushHampaData(testDb, mockFetch);
    expect(res.syncedAt).toBeTruthy();
    expect(putAttempts).toBe(2);
    const lastUploadedBody = uploadedBodies[uploadedBodies.length - 1];
    expect(lastUploadedBody?.sha).toBe('sha-v2');

    const decoded = JSON.parse(base64ToUtf8(String(lastUploadedBody?.content ?? '')));
    expect(decoded.data.thoughtRecords).toHaveLength(2);
    expect(decoded.data.settings.github).toBeUndefined();

    // Local token must still be intact
    const localSettings = await testDb.settings.get('main');
    expect(localSettings?.github?.token).toBe('ghp_secret_test_token');
    expect(localSettings?.github?.lastSyncedAt).toBe(res.syncedAt);
  });

  it('throws 409 GitHubApiError when Saga mín SHA changed remotely', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          sha: 'newer-sha',
          content: utf8ToBase64('# Breytist annars staðar'),
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    await expect(
      pushStoryMarkdown('# Mín útgáfa', 'old-sha', testDb, mockFetch),
    ).rejects.toThrow(GitHubApiError);
  });

  it('prevents deleted ThoughtRecord and converted QuickMood from resurrecting via tombstones', async () => {
    const deletedThought: ThoughtRecord = {
      id: 'del-thought-1',
      dateKey: '2026-12-24',
      createdAt: '2026-12-24T08:00:00.000Z',
      updatedAt: '2026-12-24T08:05:00.000Z',
      status: 'draft',
      situation: { description: 'Á að eyðast', tags: [] },
      emotions: [],
      thoughts: [],
      thoughtGroups: [],
    };
    const convertedMood = {
      id: 'qm-converted-1',
      dateKey: '2026-12-24',
      createdAt: '2026-12-24T09:00:00.000Z',
      updatedAt: '2026-12-24T09:00:00.000Z',
      emotions: [{ id: 'e1', emotionId: 'hamingja.ro', intensity: 6 }],
    };

    await recordDeletion('thoughtRecords', 'del-thought-1', testDb);
    await recordDeletion('quickMoods', 'qm-converted-1', testDb);

    const remoteBackup = {
      app: 'HAMpa',
      schemaVersion: 2,
      exportedAt: '2026-12-24T11:00:00.000Z',
      data: {
        thoughtRecords: [deletedThought],
        quickMoods: [convertedMood],
        diaryEntries: [],
        settings: createDefaultSettings(),
      },
    };

    let uploaded: Record<string, unknown> | undefined;
    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'GET') {
          return new Response(
            JSON.stringify({
              sha: 'sha-1',
              content: utf8ToBase64(JSON.stringify(remoteBackup)),
            }),
            { status: 200 },
          );
        }
        uploaded = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ content: { sha: 'sha-2' } }), { status: 200 });
      },
    ) as unknown as typeof fetch;

    await pushHampaData(testDb, mockFetch);
    const decoded = JSON.parse(base64ToUtf8(String(uploaded?.content ?? '')));
    expect(decoded.data.thoughtRecords).toHaveLength(0);
    expect(decoded.data.quickMoods).toHaveLength(0);
    expect(decoded.data.tombstones).toHaveLength(2);
    expect(await testDb.thoughtRecords.get('del-thought-1')).toBeUndefined();
    expect(await testDb.quickMoods.get('qm-converted-1')).toBeUndefined();
  });

  it('throws instead of overwriting when remote hampa.json or weights.json is corrupt', async () => {
    const corruptFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            sha: 'sha-bad',
            content: utf8ToBase64('{corrupt json'),
          }),
          { status: 200 },
        );
      }
      throw new Error('PUT must not be called for corrupt remote file');
    }) as unknown as typeof fetch;

    await expect(pushHampaData(testDb, corruptFetch)).rejects.toThrow();
    await expect(
      pushWeights([{ id: 'w1', dateKey: '2026-12-24', kg: 80, source: 'manual' }], testDb, corruptFetch),
    ).rejects.toThrow();
  });

  it('preserves remote recipient and milestones in pushHealthConfig when local fallback fields are empty', async () => {
    const remoteConfig: RemoteHealthConfig = {
      email: {
        recipient: 'remote@example.com',
        morningEnabled: true,
        eveningEnabled: true,
        morningTime: '08:30',
        eveningTime: '20:30',
        timezone: 'Atlantic/Reykjavik',
      },
      milestones: [{ dateKey: '2026-12-08', label: 'Tímamót', type: 'medication' }],
    };

    const localFallback: RemoteHealthConfig = {
      email: {
        recipient: '',
        morningEnabled: false,
        eveningEnabled: true,
        morningTime: '09:00',
        eveningTime: '20:00',
        timezone: 'Atlantic/Reykjavik',
      },
      milestones: [],
    };

    let uploaded: RemoteHealthConfig | undefined;
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            sha: 'sha-cfg-1',
            content: utf8ToBase64(JSON.stringify(remoteConfig)),
          }),
          { status: 200 },
        );
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as { content: string };
      uploaded = JSON.parse(base64ToUtf8(body.content)) as RemoteHealthConfig;
      return new Response(JSON.stringify({ content: { sha: 'sha-cfg-2' } }), { status: 200 });
    }) as unknown as typeof fetch;

    const merged = await pushHealthConfig(localFallback, testDb, mockFetch);
    expect(merged.email.recipient).toBe('remote@example.com');
    expect(merged.email.morningEnabled).toBe(false);
    expect(merged.milestones).toEqual(remoteConfig.milestones);
    expect(uploaded?.email.recipient).toBe('remote@example.com');
    expect(uploaded?.milestones).toEqual(remoteConfig.milestones);
  });

  it('uses cache: no-store and falls back to raw mode when encoding is none', async () => {
    const settings = await testDb.settings.get('main');
    const gh = settings!.github!;
    const calls: Array<{ init?: RequestInit }> = [];

    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ init });
      const headers = new Headers(init?.headers);
      if (headers.get('Accept')?.includes('application/vnd.github.raw+json')) {
        return new Response('{"ok":true}', { status: 200 });
      }
      return new Response(
        JSON.stringify({ sha: 'sha-large', encoding: 'none', size: 2_000_000, content: '' }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const file = await getGitHubFile(gh, 'data/garmin.json', mockFetch);
    expect(file).toEqual({ content: '{"ok":true}', sha: 'sha-large' });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.init?.cache).toBe('no-store');
    expect(calls[1]?.init?.cache).toBe('no-store');
    expect(new Headers(calls[1]?.init?.headers).get('Accept')).toBe(
      'application/vnd.github.raw+json',
    );
  });

  it('parses locale numbers with thousands separators and rejects invalid DD/MM/YYYY dates', () => {
    expect(parseLocaleNumber('1.234,5')).toBe(1234.5);
    expect(parseLocaleNumber('-3,100.4')).toBe(-3100.4);
    expect(parseLocaleNumber('1.234.567')).toBe(1234567);

    const csv = [
      'Date;Time;kg',
      '11/25/2026;07:00;82.0', // MM/DD/YYYY invalid under DD/MM/YYYY
      '25/11/2026;07:00;82,5',
    ].join('\n');
    const entries = parseHealthManagerProCsv(csv);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ dateKey: '2026-11-25', kg: 82.5 });
  });
});
