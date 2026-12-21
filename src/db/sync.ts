import { LEVEL_LABELS } from '../data/defaults';
import { getEmotionById } from '../data/emotionWheel';
import { formatTimeOfDay } from '../domain/dates';
import { exportBackup } from './backup';
import { db, ensureSettings, type HampaDB } from './db';
import type {
  CloudSyncSettings,
  DiaryEntry,
  HampaBackupV1,
  QuickMoodEntry,
  ThoughtRecord,
} from './schema';

export interface HampaFeedRow {
  dateKey: string;
  time: string;
  kind: 'Líðan' | 'Dagbók' | 'Hugsanaskrá';
  emotions: string;
  moodEnergy: string;
  habits: string;
  note: string;
  hampaId: string;
}

export interface DailyHealthSummary {
  dateKey: string;
  morningMood: number | '';
  morningEnergy: number | '';
  eveningMood: number | '';
  interest: number | '';
  medsAndVitD: string;
  eveningPhone: string;
  eveningEating: string;
  hampaEmotionsAndNotes: string;
  thoughtRecordCount: number | '';
}

export interface HeilsugognSyncPayload {
  token: string;
  source: 'HAMpa';
  syncedAt: string;
  feedRows: HampaFeedRow[];
  dailySummaries: DailyHealthSummary[];
  backup: HampaBackupV1;
}

export interface SyncResult {
  ok: boolean;
  syncedAt?: string;
  error?: string;
  dailyCount?: number;
  feedCount?: number;
}

function formatEmotionList(
  emotions: Array<{ emotionId: string; intensity: number }>,
): string {
  return emotions
    .map((em) => {
      const node = getEmotionById(em.emotionId);
      const label = node?.label ?? em.emotionId;
      return `${label} (${em.intensity}%)`;
    })
    .join(', ');
}

function formatHabitsSummary(entry: DiaryEntry): string {
  const habits = entry.evening?.habits ?? [];
  return habits
    .filter((h) => h.answer !== null)
    .map((h) => `${h.label}: ${h.answer ? 'Já' : 'Nei'}`)
    .join('; ');
}

function detectMedsHabit(entry?: DiaryEntry): string {
  const habits = entry?.evening?.habits ?? [];
  const meds = habits.find((h) => {
    const lower = h.label.toLowerCase();
    return (
      lower.includes('lyf') ||
      lower.includes('bupropion') ||
      lower.includes('vítamín') ||
      lower.includes('vitamin')
    );
  });
  if (!meds || meds.answer === null) return '';
  return meds.answer ? 'Já' : 'Nei';
}

export async function buildHeilsugognPayload(
  database: HampaDB = db,
  token = '',
): Promise<HeilsugognSyncPayload> {
  const [thoughtRecords, quickMoods, diaryEntries, backup] = await Promise.all([
    database.thoughtRecords.toArray(),
    database.quickMoods.toArray(),
    database.diaryEntries.toArray(),
    exportBackup(database),
  ]);

  const feedRows: HampaFeedRow[] = [];

  for (const m of quickMoods) {
    feedRows.push({
      dateKey: m.dateKey,
      time: formatTimeOfDay(m.createdAt),
      kind: 'Líðan',
      emotions: formatEmotionList(m.emotions),
      moodEnergy: '',
      habits: '',
      note: m.note.trim(),
      hampaId: `mood:${m.id}`,
    });
  }

  for (const d of diaryEntries) {
    const moodParts: string[] = [];
    if (typeof d.morning?.mood === 'number') {
      moodParts.push(`Morgunskap ${d.morning.mood}/5`);
    }
    if (typeof d.morning?.energy === 'number') {
      moodParts.push(`Orka ${d.morning.energy}/5`);
    }
    if (typeof d.evening?.mood === 'number') {
      moodParts.push(`Kvöldskap ${d.evening.mood}/5`);
    }
    if (typeof d.evening?.interest === 'number') {
      moodParts.push(`Áhugi ${d.evening.interest}/5`);
    }

    const noteParts: string[] = [];
    if (d.morning?.gratitude?.trim()) {
      noteParts.push(`Þakklæti: ${d.morning.gratitude.trim()}`);
    }
    if (d.evening?.foodAndDrink?.trim()) {
      noteParts.push(`Matur/drykkur: ${d.evening.foodAndDrink.trim()}`);
    }
    if (d.evening?.eveningPhone) {
      noteParts.push(`Kvöldsími: ${LEVEL_LABELS[d.evening.eveningPhone]}`);
    }
    if (d.evening?.eveningEating) {
      noteParts.push(`Kvöldát: ${LEVEL_LABELS[d.evening.eveningEating]}`);
    }

    feedRows.push({
      dateKey: d.dateKey,
      time: formatTimeOfDay(d.updatedAt),
      kind: 'Dagbók',
      emotions: '',
      moodEnergy: moodParts.join(', '),
      habits: formatHabitsSummary(d),
      note: noteParts.join(' | '),
      hampaId: `diary:${d.dateKey}`,
    });
  }

  for (const r of thoughtRecords) {
    const balanced = r.thoughtGroups
      .map((g) => g.balancedThought.trim())
      .filter(Boolean)
      .join(' / ');
    const noteParts = [r.situation.description.trim()];
    if (balanced) {
      noteParts.push(`Endurmat: ${balanced}`);
    }
    feedRows.push({
      dateKey: r.dateKey,
      time: formatTimeOfDay(r.createdAt),
      kind: 'Hugsanaskrá',
      emotions: formatEmotionList(
        r.emotions.map((em) => ({
          emotionId: em.emotionId,
          intensity: em.intensityBefore,
        })),
      ),
      moodEnergy: r.status === 'completed' ? 'Lokið' : r.status === 'incomplete' ? 'Óklárað' : 'Uppkast',
      habits: r.situation.tags.join(', '),
      note: noteParts.filter(Boolean).join(' | '),
      hampaId: `thought:${r.id}`,
    });
  }

  feedRows.sort((a, b) =>
    `${a.dateKey} ${a.time}`.localeCompare(`${b.dateKey} ${b.time}`),
  );

  // Build daily merged summaries per dateKey (maps directly to Dagleg_skraning L..T)
  const allDates = new Set<string>();
  const diaryByDate = new Map<string, DiaryEntry>();
  const moodsByDate = new Map<string, QuickMoodEntry[]>();
  const thoughtsByDate = new Map<string, ThoughtRecord[]>();

  for (const d of diaryEntries) {
    allDates.add(d.dateKey);
    diaryByDate.set(d.dateKey, d);
  }
  for (const m of quickMoods) {
    allDates.add(m.dateKey);
    const list = moodsByDate.get(m.dateKey) ?? [];
    list.push(m);
    moodsByDate.set(m.dateKey, list);
  }
  for (const r of thoughtRecords) {
    allDates.add(r.dateKey);
    const list = thoughtsByDate.get(r.dateKey) ?? [];
    list.push(r);
    thoughtsByDate.set(r.dateKey, list);
  }

  const dailySummaries: DailyHealthSummary[] = Array.from(allDates)
    .sort()
    .map((dateKey) => {
      const d = diaryByDate.get(dateKey);
      const moods = moodsByDate.get(dateKey) ?? [];
      const thoughts = thoughtsByDate.get(dateKey) ?? [];

      const summaryParts: string[] = [];
      for (const m of moods) {
        const ems = formatEmotionList(m.emotions);
        const piece = m.note.trim() ? `${ems} — ${m.note.trim()}` : ems;
        if (piece) summaryParts.push(piece);
      }
      if (d?.morning?.gratitude?.trim()) {
        summaryParts.push(`Þakklæti: ${d.morning.gratitude.trim()}`);
      }
      if (d?.evening?.foodAndDrink?.trim()) {
        summaryParts.push(`Matur: ${d.evening.foodAndDrink.trim()}`);
      }

      return {
        dateKey,
        morningMood: typeof d?.morning?.mood === 'number' ? d.morning.mood : '',
        morningEnergy:
          typeof d?.morning?.energy === 'number' ? d.morning.energy : '',
        eveningMood: typeof d?.evening?.mood === 'number' ? d.evening.mood : '',
        interest:
          typeof d?.evening?.interest === 'number' ? d.evening.interest : '',
        medsAndVitD: detectMedsHabit(d),
        eveningPhone: d?.evening?.eveningPhone
          ? LEVEL_LABELS[d.evening.eveningPhone]
          : '',
        eveningEating: d?.evening?.eveningEating
          ? LEVEL_LABELS[d.evening.eveningEating]
          : '',
        hampaEmotionsAndNotes: summaryParts.join(' | '),
        thoughtRecordCount: thoughts.length > 0 ? thoughts.length : '',
      };
    });

  return {
    token,
    source: 'HAMpa',
    syncedAt: new Date().toISOString(),
    feedRows,
    dailySummaries,
    backup,
  };
}

export function isSyncConfigured(sync?: CloudSyncSettings): boolean {
  return Boolean(sync?.endpointUrl?.trim() && sync?.syncToken?.trim());
}

export async function syncToHeilsugogn(
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<SyncResult> {
  const settings = await ensureSettings(database);
  const sync = settings.sync;
  if (!sync || !isSyncConfigured(sync)) {
    return {
      ok: false,
      error: 'Vefslóð og samstillingarlykill þurfa að vera skráð í stillingum.',
    };
  }

  const endpoint = sync.endpointUrl.trim();
  const payload = await buildHeilsugognPayload(database, sync.syncToken.trim());

  try {
    // Use text/plain so Google Apps Script Web App avoids CORS preflight issues
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text();
    let parsed: { ok?: boolean; error?: string; syncedAt?: string } = {};
    try {
      parsed = JSON.parse(rawText) as {
        ok?: boolean;
        error?: string;
        syncedAt?: string;
      };
    } catch {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    }

    if (!response.ok || parsed.ok === false) {
      const errMsg = parsed.error || `Samstilling mistókst (HTTP ${response.status}).`;
      await database.settings.put({
        ...settings,
        sync: { ...sync, lastSyncError: errMsg },
      });
      return { ok: false, error: errMsg };
    }

    const syncedAt = parsed.syncedAt || new Date().toISOString();
    await database.settings.put({
      ...settings,
      sync: { ...sync, lastSyncedAt: syncedAt, lastSyncError: undefined },
    });
    return {
      ok: true,
      syncedAt,
      dailyCount: payload.dailySummaries.length,
      feedCount: payload.feedRows.length,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? `Tenging mistókst: ${err.message}`
        : 'Tenging við Heilsugögn mistókst.';
    await database.settings.put({
      ...settings,
      sync: { ...sync, lastSyncError: errMsg },
    });
    return { ok: false, error: errMsg };
  }
}

let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleAutoSync(database: HampaDB = db): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  if (autoSyncTimer !== null) {
    clearTimeout(autoSyncTimer);
  }
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    void ensureSettings(database).then((settings) => {
      if (settings.sync?.autoSync && isSyncConfigured(settings.sync)) {
        void syncToHeilsugogn(database);
      }
    });
  }, 2500);
}
