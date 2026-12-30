import { createDefaultSettings, db, makeTombstoneId, type HampaDB } from './db';
import { normalizeIntensityTo10 } from '../data/emotionWheel';
import {
  convertLegacyBackup,
  isLegacyHugsanaskraBackup,
} from './legacyImport';
import type {
  AppSettings,
  DeletionEntityKind,
  DeletionTombstone,
  DiaryEntry,
  HampaBackupV1,
  QuickMoodEntry,
  TagGroupMap,
  ThoughtRecord,
} from './schema';

export interface BackupSummary {
  exportedAt: string;
  thoughtRecordsCount: number;
  quickMoodsCount: number;
  diaryEntriesCount: number;
  sourceLabel?: string;
}

export type ParseBackupResult =
  | { ok: true; backup: HampaBackupV1; summary: BackupSummary }
  | { ok: false; error: string };

function scaleV1IntensityTo10(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(1, Math.min(10, Math.round(value / 10)));
}

export function normalizeThoughtRecordIntensities(
  record: ThoughtRecord,
  fromV1 = false,
): ThoughtRecord {
  const scale = fromV1 ? scaleV1IntensityTo10 : normalizeIntensityTo10;
  return {
    ...record,
    emotions: record.emotions.map((em) => ({
      ...em,
      intensityBefore: scale(em.intensityBefore),
      ...(typeof em.intensityAfter === 'number'
        ? { intensityAfter: scale(em.intensityAfter) }
        : {}),
    })),
  };
}

export function normalizeQuickMoodIntensities(
  mood: QuickMoodEntry,
  fromV1 = false,
): QuickMoodEntry {
  const scale = fromV1 ? scaleV1IntensityTo10 : normalizeIntensityTo10;
  return {
    ...mood,
    note: typeof mood.note === 'string' ? mood.note : '',
    updatedAt: typeof mood.updatedAt === 'string' ? mood.updatedAt : mood.createdAt,
    emotions: mood.emotions.map((em) => ({
      ...em,
      intensity: scale(em.intensity),
    })),
  };
}

export async function exportBackup(database: HampaDB = db): Promise<HampaBackupV1> {
  const [thoughtRecords, quickMoods, diaryEntries, maybeSettings, tombstones] =
    await Promise.all([
      database.thoughtRecords.toArray(),
      database.quickMoods.toArray(),
      database.diaryEntries.toArray(),
      database.settings.get('main'),
      database.tombstones.toArray(),
    ]);

  const rawSettings = maybeSettings ?? createDefaultSettings();
  const { github: _omittedGitHub, ...exportableSettings } = rawSettings;
  void _omittedGitHub;

  return {
    app: 'HAMpa',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    data: {
      thoughtRecords: thoughtRecords.map((r) => normalizeThoughtRecordIntensities(r)),
      quickMoods: quickMoods.map((m) => normalizeQuickMoodIntensities(m)),
      diaryEntries,
      settings: exportableSettings,
      ...(tombstones.length > 0 ? { tombstones } : {}),
    },
  };
}

export function downloadBackupFile(backup: HampaBackupV1, dateKey: string): void {
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `hampa-afrit-${dateKey}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidThoughtRecord(item: unknown): item is ThoughtRecord {
  return (
    isObjectRecord(item) &&
    typeof item.id === 'string' &&
    typeof item.dateKey === 'string' &&
    typeof item.createdAt === 'string' &&
    typeof item.updatedAt === 'string' &&
    (item.status === 'draft' ||
      item.status === 'incomplete' ||
      item.status === 'completed') &&
    isObjectRecord(item.situation) &&
    Array.isArray(item.emotions) &&
    Array.isArray(item.thoughts) &&
    Array.isArray(item.thoughtGroups)
  );
}

function isValidQuickMood(item: unknown): item is QuickMoodEntry {
  return (
    isObjectRecord(item) &&
    typeof item.id === 'string' &&
    typeof item.dateKey === 'string' &&
    typeof item.createdAt === 'string' &&
    Array.isArray(item.emotions)
  );
}

function isValidDiaryEntry(item: unknown): item is DiaryEntry {
  return (
    isObjectRecord(item) &&
    typeof item.dateKey === 'string' &&
    typeof item.updatedAt === 'string'
  );
}

function isValidDeletionKind(value: unknown): value is DeletionEntityKind {
  return (
    value === 'thoughtRecords' ||
    value === 'quickMoods' ||
    value === 'diaryEntries'
  );
}

function isValidTombstone(item: unknown): item is DeletionTombstone {
  return (
    isObjectRecord(item) &&
    typeof item.id === 'string' &&
    isValidDeletionKind(item.kind) &&
    typeof item.entityId === 'string' &&
    typeof item.deletedAt === 'string'
  );
}

function normalizeTagGroupMap(raw: unknown): TagGroupMap | undefined {
  if (!isObjectRecord(raw)) return undefined;
  const pick = (v: unknown) =>
    Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];
  return {
    tema: pick(raw.tema),
    folk: pick(raw.folk),
    stadur: pick(raw.stadur),
  };
}

export function parseAndValidateBackup(rawText: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Skráin er ekki gild JSON-skrá.',
    };
  }

  if (!isObjectRecord(parsed)) {
    return { ok: false, error: 'Ógilt snið á afritsskrá.' };
  }

  if (isLegacyHugsanaskraBackup(parsed)) {
    return convertLegacyBackup(parsed);
  }

  if (parsed.app !== 'HAMpa') {
    return {
      ok: false,
      error: 'Þetta virðist ekki vera afritsskrá frá HAMpa.',
    };
  }

  if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) {
    return {
      ok: false,
      error: `Óþekkt útgáfunúmer afrits (${String(parsed.schemaVersion)}).`,
    };
  }

  const fromV1 = parsed.schemaVersion === 1;
  const data = parsed.data;
  if (!isObjectRecord(data)) {
    return { ok: false, error: 'Gagnahluti vantar í afritsskrána.' };
  }

  if (
    !Array.isArray(data.thoughtRecords) ||
    !Array.isArray(data.quickMoods) ||
    !Array.isArray(data.diaryEntries)
  ) {
    return { ok: false, error: 'Gagnalistar í afritsskrá eru skemmdir.' };
  }

  if (
    !data.thoughtRecords.every(isValidThoughtRecord) ||
    !data.quickMoods.every(isValidQuickMood) ||
    !data.diaryEntries.every(isValidDiaryEntry)
  ) {
    return {
      ok: false,
      error: 'Sumar færslur í afritsskránni eru ógildar eða skemmdar.',
    };
  }

  const rawSettings = isObjectRecord(data.settings)
    ? (data.settings as Partial<AppSettings>)
    : {};
  const defaults = createDefaultSettings();
  const groupedCustomTags = normalizeTagGroupMap(rawSettings.groupedCustomTags);
  const groupedHiddenTags = normalizeTagGroupMap(rawSettings.groupedHiddenTags);
  const normalizedSettings: AppSettings = {
    id: 'main',
    ...(typeof rawSettings.updatedAt === 'string'
      ? { updatedAt: rawSettings.updatedAt }
      : {}),
    theme:
      rawSettings.theme === 'auto' ||
      rawSettings.theme === 'light' ||
      rawSettings.theme === 'dark' ||
      rawSettings.theme === 'system'
        ? rawSettings.theme
        : defaults.theme,
    customTags: Array.isArray(rawSettings.customTags)
      ? rawSettings.customTags.filter((t): t is string => typeof t === 'string')
      : defaults.customTags,
    hiddenDefaultTags: Array.isArray(rawSettings.hiddenDefaultTags)
      ? rawSettings.hiddenDefaultTags.filter(
          (t): t is string => typeof t === 'string',
        )
      : defaults.hiddenDefaultTags,
    ...(groupedCustomTags ? { groupedCustomTags } : {}),
    ...(groupedHiddenTags ? { groupedHiddenTags } : {}),
    eveningHabits: Array.isArray(rawSettings.eveningHabits)
      ? rawSettings.eveningHabits
          .filter(
            (h): h is AppSettings['eveningHabits'][number] =>
              isObjectRecord(h) &&
              typeof h.id === 'string' &&
              typeof h.label === 'string' &&
              typeof h.active === 'boolean',
          )
          .map((h) => ({
            ...h,
            ...(h.period === 'morning' || h.period === 'evening'
              ? { period: h.period }
              : {}),
          }))
      : defaults.eveningHabits,
  };

  const thoughtRecords = data.thoughtRecords.map((r) =>
    normalizeThoughtRecordIntensities(r, fromV1),
  );
  const quickMoods = data.quickMoods.map((m) =>
    normalizeQuickMoodIntensities(m, fromV1),
  );
  const tombstones = Array.isArray(data.tombstones)
    ? data.tombstones.filter(isValidTombstone)
    : undefined;

  const backup: HampaBackupV1 = {
    app: 'HAMpa',
    schemaVersion: 2,
    exportedAt:
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : new Date().toISOString(),
    data: {
      thoughtRecords,
      quickMoods,
      diaryEntries: data.diaryEntries,
      settings: normalizedSettings,
      ...(tombstones && tombstones.length > 0 ? { tombstones } : {}),
    },
  };

  return {
    ok: true,
    backup,
    summary: {
      exportedAt: backup.exportedAt,
      thoughtRecordsCount: backup.data.thoughtRecords.length,
      quickMoodsCount: backup.data.quickMoods.length,
      diaryEntriesCount: backup.data.diaryEntries.length,
    },
  };
}

export function mergeDiaryEntry(local: DiaryEntry, incoming: DiaryEntry): DiaryEntry {
  const incomingIsNewer = incoming.updatedAt > local.updatedAt;
  const morning =
    local.morning && incoming.morning
      ? incomingIsNewer
        ? incoming.morning
        : local.morning
      : (local.morning ?? incoming.morning);
  const evening =
    local.evening && incoming.evening
      ? incomingIsNewer
        ? incoming.evening
        : local.evening
      : (local.evening ?? incoming.evening);

  return {
    dateKey: local.dateKey,
    updatedAt: incomingIsNewer ? incoming.updatedAt : local.updatedAt,
    ...(morning ? { morning } : {}),
    ...(evening ? { evening } : {}),
  };
}

function mergeTagGroupMaps(
  a?: TagGroupMap,
  b?: TagGroupMap,
): TagGroupMap | undefined {
  if (!a && !b) return undefined;
  const union = (x: string[] = [], y: string[] = []) =>
    Array.from(new Set([...x, ...y]));
  return {
    tema: union(a?.tema, b?.tema),
    folk: union(a?.folk, b?.folk),
    stadur: union(a?.stadur, b?.stadur),
  };
}

export function mergeSettings(
  local: AppSettings,
  incoming: AppSettings,
): AppSettings {
  if (
    (local.updatedAt || incoming.updatedAt) &&
    local.updatedAt !== incoming.updatedAt
  ) {
    const incomingWins = (incoming.updatedAt ?? '') > (local.updatedAt ?? '');
    const winner = incomingWins ? incoming : local;
    return {
      id: 'main',
      updatedAt: winner.updatedAt,
      theme: local.theme,
      customTags: [...winner.customTags],
      hiddenDefaultTags: [...winner.hiddenDefaultTags],
      ...(winner.groupedCustomTags
        ? {
            groupedCustomTags: {
              tema: [...winner.groupedCustomTags.tema],
              folk: [...winner.groupedCustomTags.folk],
              stadur: [...winner.groupedCustomTags.stadur],
            },
          }
        : {}),
      ...(winner.groupedHiddenTags
        ? {
            groupedHiddenTags: {
              tema: [...winner.groupedHiddenTags.tema],
              folk: [...winner.groupedHiddenTags.folk],
              stadur: [...winner.groupedHiddenTags.stadur],
            },
          }
        : {}),
      eveningHabits: winner.eveningHabits.map((h) => ({ ...h })),
      ...(local.github ? { github: local.github } : {}),
    };
  }

  const customTagsSet = new Set([...local.customTags, ...incoming.customTags]);
  const hiddenSet = new Set([
    ...local.hiddenDefaultTags,
    ...incoming.hiddenDefaultTags,
  ]);
  const habitMap = new Map(local.eveningHabits.map((h) => [h.id, h]));
  for (const habit of incoming.eveningHabits) {
    if (!habitMap.has(habit.id)) {
      habitMap.set(habit.id, habit);
    }
  }
  const groupedCustomTags = mergeTagGroupMaps(
    local.groupedCustomTags,
    incoming.groupedCustomTags,
  );
  const groupedHiddenTags = mergeTagGroupMaps(
    local.groupedHiddenTags,
    incoming.groupedHiddenTags,
  );
  return {
    id: 'main',
    ...(local.updatedAt ? { updatedAt: local.updatedAt } : {}),
    theme: local.theme,
    customTags: Array.from(customTagsSet),
    hiddenDefaultTags: Array.from(hiddenSet),
    ...(groupedCustomTags ? { groupedCustomTags } : {}),
    ...(groupedHiddenTags ? { groupedHiddenTags } : {}),
    eveningHabits: Array.from(habitMap.values()),
    ...(local.github ? { github: local.github } : {}),
  };
}

export async function restoreBackup(
  database: HampaDB,
  backup: HampaBackupV1,
  mode: 'merge' | 'replace',
): Promise<void> {
  const normalizedThoughts = backup.data.thoughtRecords.map((r) =>
    normalizeThoughtRecordIntensities(r),
  );
  const normalizedMoods = backup.data.quickMoods.map((m) =>
    normalizeQuickMoodIntensities(m),
  );
  const incomingTombstones = backup.data.tombstones ?? [];

  await database.transaction(
    'rw',
    database.thoughtRecords,
    database.quickMoods,
    database.diaryEntries,
    database.settings,
    database.tombstones,
    async () => {
      if (mode === 'replace') {
        const currentSettings = await database.settings.get('main');
        await Promise.all([
          database.thoughtRecords.clear(),
          database.quickMoods.clear(),
          database.diaryEntries.clear(),
          database.settings.clear(),
          database.tombstones.clear(),
        ]);
        if (normalizedThoughts.length > 0) {
          await database.thoughtRecords.bulkPut(normalizedThoughts);
        }
        if (normalizedMoods.length > 0) {
          await database.quickMoods.bulkPut(normalizedMoods);
        }
        if (backup.data.diaryEntries.length > 0) {
          await database.diaryEntries.bulkPut(backup.data.diaryEntries);
        }
        if (incomingTombstones.length > 0) {
          await database.tombstones.bulkPut(incomingTombstones);
        }
        await database.settings.put({
          ...backup.data.settings,
          id: 'main',
          ...(currentSettings?.github ? { github: currentSettings.github } : {}),
        });
        return;
      }

      // Merge mode
      const [
        existingThoughts,
        existingMoods,
        existingDiary,
        existingSettings,
        existingTombstones,
      ] = await Promise.all([
        database.thoughtRecords.toArray(),
        database.quickMoods.toArray(),
        database.diaryEntries.toArray(),
        database.settings.get('main'),
        database.tombstones.toArray(),
      ]);

      const tombstoneMap = new Map<string, DeletionTombstone>();
      for (const t of [...existingTombstones, ...incomingTombstones]) {
        const prev = tombstoneMap.get(t.id);
        if (!prev || t.deletedAt > prev.deletedAt) {
          tombstoneMap.set(t.id, t);
        }
      }

      const thoughtMap = new Map(existingThoughts.map((r) => [r.id, r]));
      for (const incoming of normalizedThoughts) {
        const local = thoughtMap.get(incoming.id);
        if (!local || incoming.updatedAt > local.updatedAt) {
          thoughtMap.set(incoming.id, incoming);
        }
      }
      const deletedThoughtIds: string[] = [];
      for (const [id, record] of Array.from(thoughtMap.entries())) {
        const tKey = makeTombstoneId('thoughtRecords', id);
        const tomb = tombstoneMap.get(tKey);
        if (!tomb) continue;
        if (tomb.deletedAt >= record.updatedAt) {
          thoughtMap.delete(id);
          deletedThoughtIds.push(id);
        } else {
          tombstoneMap.delete(tKey);
        }
      }

      const moodMap = new Map(existingMoods.map((m) => [m.id, m]));
      for (const incoming of normalizedMoods) {
        const local = moodMap.get(incoming.id);
        if (!local || incoming.updatedAt > local.updatedAt) {
          moodMap.set(incoming.id, incoming);
        }
      }
      const deletedMoodIds: string[] = [];
      for (const [id, mood] of Array.from(moodMap.entries())) {
        const tKey = makeTombstoneId('quickMoods', id);
        const tomb = tombstoneMap.get(tKey);
        if (!tomb) continue;
        if (tomb.deletedAt >= mood.updatedAt) {
          moodMap.delete(id);
          deletedMoodIds.push(id);
        } else {
          tombstoneMap.delete(tKey);
        }
      }

      const diaryMap = new Map(existingDiary.map((d) => [d.dateKey, d]));
      for (const incoming of backup.data.diaryEntries) {
        const local = diaryMap.get(incoming.dateKey);
        diaryMap.set(
          incoming.dateKey,
          local ? mergeDiaryEntry(local, incoming) : incoming,
        );
      }
      const deletedDiaryIds: string[] = [];
      for (const [dateKey, entry] of Array.from(diaryMap.entries())) {
        const tKey = makeTombstoneId('diaryEntries', dateKey);
        const tomb = tombstoneMap.get(tKey);
        if (!tomb) continue;
        if (tomb.deletedAt >= entry.updatedAt) {
          diaryMap.delete(dateKey);
          deletedDiaryIds.push(dateKey);
        } else {
          tombstoneMap.delete(tKey);
        }
      }

      const mergedSettings = existingSettings
        ? mergeSettings(existingSettings, backup.data.settings)
        : { ...backup.data.settings, id: 'main' as const };

      if (deletedThoughtIds.length > 0) {
        await database.thoughtRecords.bulkDelete(deletedThoughtIds);
      }
      if (deletedMoodIds.length > 0) {
        await database.quickMoods.bulkDelete(deletedMoodIds);
      }
      if (deletedDiaryIds.length > 0) {
        await database.diaryEntries.bulkDelete(deletedDiaryIds);
      }
      await database.tombstones.clear();
      if (tombstoneMap.size > 0) {
        await database.tombstones.bulkPut(Array.from(tombstoneMap.values()));
      }

      if (thoughtMap.size > 0) {
        await database.thoughtRecords.bulkPut(Array.from(thoughtMap.values()));
      }
      if (moodMap.size > 0) {
        await database.quickMoods.bulkPut(Array.from(moodMap.values()));
      }
      if (diaryMap.size > 0) {
        await database.diaryEntries.bulkPut(Array.from(diaryMap.values()));
      }
      await database.settings.put(mergedSettings);
    },
  );
}
