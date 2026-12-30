import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_EVENING_HABITS, DEFAULT_TAGS, TAG_GROUPS } from '../data/defaults';
import { normalizeIntensityTo10 } from '../data/emotionWheel';
import type {
  AppSettings,
  DeletionEntityKind,
  DeletionTombstone,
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
  tombstones!: Table<DeletionTombstone, string>;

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

    this.version(3).stores({
      thoughtRecords: 'id, dateKey, status, createdAt, updatedAt',
      quickMoods: 'id, dateKey, createdAt',
      diaryEntries: 'dateKey, updatedAt',
      settings: 'id',
      healthCache: 'id',
      tombstones: 'id, kind, deletedAt',
    });

    this.version(4)
      .stores({
        thoughtRecords: 'id, dateKey, status, createdAt, updatedAt',
        quickMoods: 'id, dateKey, createdAt',
        diaryEntries: 'dateKey, updatedAt',
        settings: 'id',
        healthCache: 'id',
        tombstones: 'id, kind, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table<AppSettings>('settings')
          .toCollection()
          .modify((s) => {
            if (s.id === 'main' && s.theme === 'system') {
              s.theme = 'auto';
            }
          });
      });
  }
}

export const db = new HampaDB();

export function makeTombstoneId(
  kind: DeletionEntityKind,
  entityId: string,
): string {
  return `${kind}:${entityId}`;
}

export async function recordDeletion(
  kind: DeletionEntityKind,
  entityId: string,
  database: HampaDB = db,
): Promise<void> {
  const tombstone: DeletionTombstone = {
    id: makeTombstoneId(kind, entityId),
    kind,
    entityId,
    deletedAt: new Date().toISOString(),
  };
  await database.transaction(
    'rw',
    database[kind],
    database.tombstones,
    async () => {
      await database[kind].delete(entityId);
      await database.tombstones.put(tombstone);
    },
  );
}

export async function clearDeletionTombstone(
  kind: DeletionEntityKind,
  entityId: string,
  database: HampaDB = db,
): Promise<void> {
  await database.tombstones.delete(makeTombstoneId(kind, entityId));
}

export function createDefaultSettings(): AppSettings {
  return {
    id: 'main',
    theme: 'auto',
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

export function getHiddenDefaultTagsSet(settings: AppSettings): Set<string> {
  const hiddenSet = new Set(settings.hiddenDefaultTags);
  const gHidden = settings.groupedHiddenTags;
  if (gHidden) {
    for (const tag of DEFAULT_TAGS) {
      const groupsWithTag = TAG_GROUPS.filter((g) => g.items.includes(tag));
      if (
        groupsWithTag.length > 0 &&
        groupsWithTag.every((g) => gHidden[g.id]?.includes(tag))
      ) {
        hiddenSet.add(tag);
      }
    }
  }
  return hiddenSet;
}

export function getVisibleTags(settings: AppSettings): string[] {
  const hiddenSet = getHiddenDefaultTagsSet(settings);
  const visibleDefaults = DEFAULT_TAGS.filter((t) => !hiddenSet.has(t));
  const seen = new Set<string>(visibleDefaults.map((t) => t.toLowerCase()));
  const result = [...visibleDefaults];
  const gCustom = settings.groupedCustomTags;
  const allCustom = [
    ...settings.customTags,
    ...(gCustom ? [...gCustom.tema, ...gCustom.folk, ...gCustom.stadur] : []),
  ];
  for (const tag of allCustom) {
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
