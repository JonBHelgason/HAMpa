import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_EVENING_HABITS, DEFAULT_TAGS } from '../data/defaults';
import { normalizeIntensityTo10 } from '../data/emotionWheel';
import type {
  AppSettings,
  DiaryEntry,
  HealthCacheRecord,
  QuickMoodEntry,
  ThoughtRecord,
} from './schema';

export class HampaDB extends Dexie {
  thoughtRecords!: Table<ThoughtRecord, string>;
  quickMoods!: Table<QuickMoodEntry, string>;
  diaryEntries!: Table<DiaryEntry, string>;
  settings!: Table<AppSettings, string>;
  healthCache!: Table<HealthCacheRecord, string>;

  constructor(name = 'hampa-db') {
    super(name);
    this.version(1).stores({
      thoughtRecords: 'id, dateKey, status, createdAt, updatedAt',
      quickMoods: 'id, dateKey, createdAt',
      diaryEntries: 'dateKey, updatedAt',
      settings: 'id',
    });

    this.version(2)
      .stores({
        thoughtRecords: 'id, dateKey, status, createdAt, updatedAt',
        quickMoods: 'id, dateKey, createdAt',
        diaryEntries: 'dateKey, updatedAt',
        settings: 'id',
        healthCache: 'id',
      })
      .upgrade(async (tx) => {
        await tx
          .table<ThoughtRecord>('thoughtRecords')
          .toCollection()
          .modify((record) => {
            if (!Array.isArray(record.emotions)) return;
            record.emotions = record.emotions.map((em) => ({
              ...em,
              intensityBefore: normalizeIntensityTo10(em.intensityBefore),
              ...(typeof em.intensityAfter === 'number'
                ? { intensityAfter: normalizeIntensityTo10(em.intensityAfter) }
                : {}),
            }));
          });

        await tx
          .table<QuickMoodEntry>('quickMoods')
          .toCollection()
          .modify((mood) => {
            if (!Array.isArray(mood.emotions)) return;
            mood.emotions = mood.emotions.map((em) => ({
              ...em,
              intensity: normalizeIntensityTo10(em.intensity),
            }));
          });
      });
  }
}

export const db = new HampaDB();

export function createDefaultSettings(): AppSettings {
  return {
    id: 'main',
    theme: 'system',
    customTags: [],
    hiddenDefaultTags: [],
    eveningHabits: DEFAULT_EVENING_HABITS.map((h) => ({ ...h, active: true })),
  };
}

export function getDefaultHealthCache(): HealthCacheRecord {
  return {
    id: 'main',
    garmin: {},
    weights: [],
    summaries: [],
  };
}

export async function ensureSettings(database: HampaDB = db): Promise<AppSettings> {
  const existing = await database.settings.get('main');
  if (existing) {
    return existing;
  }
  const initial = createDefaultSettings();
  await database.settings.put(initial);
  return initial;
}

export function useAppSettings(): AppSettings {
  return (
    useLiveQuery(
      async () => (await db.settings.get('main')) ?? createDefaultSettings(),
      [],
    ) ?? createDefaultSettings()
  );
}

export function useHealthCache(): HealthCacheRecord {
  return (
    useLiveQuery(
      async () => (await db.healthCache.get('main')) ?? getDefaultHealthCache(),
      [],
    ) ?? getDefaultHealthCache()
  );
}

export function getVisibleTags(settings: AppSettings): string[] {
  const hiddenSet = new Set(settings.hiddenDefaultTags);
  const visibleDefaults = DEFAULT_TAGS.filter((t) => !hiddenSet.has(t));
  const seen = new Set<string>(visibleDefaults.map((t) => t.toLowerCase()));
  const result = [...visibleDefaults];
  for (const tag of settings.customTags) {
    const trimmed = tag.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}
