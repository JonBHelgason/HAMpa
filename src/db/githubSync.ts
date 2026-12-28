import {
  exportBackup,
  parseAndValidateBackup,
  restoreBackup,
} from './backup';
import { db, getDefaultHealthCache, type HampaDB } from './db';
import type {
  AppSettings,
  GarminDayRecord,
  GitHubSyncSettings,
  HealthCacheRecord,
  HealthSummaryEntry,
  RemoteHealthConfig,
  WeightEntry,
} from './schema';

export const DEFAULT_GITHUB_OWNER = 'JonBHelgason';
export const DEFAULT_GITHUB_REPO = 'heilsugogn';
export const DEFAULT_GITHUB_BRANCH = 'main';

export function isGitHubSyncConfigured(settings?: AppSettings): boolean {
  const gh = settings?.github;
  return Boolean(gh?.owner?.trim() && gh?.repo?.trim() && gh?.token?.trim());
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUtf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

interface GitHubFileResponse {
  content: string;
  sha: string;
  size?: number;
  encoding?: string;
}

export interface GitHubFileResult {
  content: string;
  sha: string;
}

export interface GetGitHubFileOptions {
  raw?: boolean;
}

export class GitHubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

function createTimeoutSignal(): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  }
  return undefined;
}

function contentsUrl(gh: GitHubSyncSettings, path: string): string {
  const cleanOwner = encodeURIComponent(gh.owner.trim());
  const cleanRepo = encodeURIComponent(gh.repo.trim());
  const cleanPath = path.split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/${cleanOwner}/${cleanRepo}/contents/${cleanPath}`;
}

function githubHeaders(token: string, accept = 'application/vnd.github+json'): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: accept,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function formatReadError(status: number, path: string, errText: string): string {
  const lower = errText.toLowerCase();
  if (status === 403 && lower.includes('too_large')) {
    return `Skráin ${path} er of stór fyrir GitHub Contents API (>1 MB).`;
  }
  if (status === 403 && lower.includes('rate limit')) {
    return 'GitHub API takmörkun (rate limit) náðist. Reyndu aftur síðar.';
  }
  if (status === 401 || status === 403) {
    return 'GitHub-lykill (PAT) virðist ógildur eða vantar aðgang (Contents: Read and write).';
  }
  return `GitHub-villa (${status}) við að lesa ${path}: ${errText.slice(0, 140)}`;
}

async function fetchRawGitHubFile(
  gh: GitHubSyncSettings,
  path: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const ref = encodeURIComponent(gh.branch.trim() || DEFAULT_GITHUB_BRANCH);
  const res = await fetchImpl(`${contentsUrl(gh, path)}?ref=${ref}`, {
    method: 'GET',
    headers: githubHeaders(gh.token, 'application/vnd.github.raw+json'),
    cache: 'no-store',
    signal: createTimeoutSignal(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new GitHubApiError(res.status, formatReadError(res.status, path, errText));
  }
  return res.text();
}

export async function getGitHubFile(
  gh: GitHubSyncSettings,
  path: string,
  fetchImpl: typeof fetch = fetch,
  options: GetGitHubFileOptions = {},
): Promise<GitHubFileResult | null> {
  const ref = encodeURIComponent(gh.branch.trim() || DEFAULT_GITHUB_BRANCH);
  const accept = options.raw
    ? 'application/vnd.github.raw+json'
    : 'application/vnd.github+json';
  const res = await fetchImpl(`${contentsUrl(gh, path)}?ref=${ref}`, {
    method: 'GET',
    headers: githubHeaders(gh.token, accept),
    cache: 'no-store',
    signal: createTimeoutSignal(),
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new GitHubApiError(res.status, formatReadError(res.status, path, errText));
  }
  if (options.raw) {
    return { content: await res.text(), sha: '' };
  }
  const json = (await res.json()) as GitHubFileResponse;
  const needsRawFallback =
    (json.encoding !== undefined && json.encoding !== 'base64') ||
    (typeof json.size === 'number' && json.size > 0 && !json.content);
  if (needsRawFallback) {
    const rawText = await fetchRawGitHubFile(gh, path, fetchImpl);
    return { content: rawText, sha: json.sha };
  }
  const decoded = base64ToUtf8(json.content ?? '');
  return { content: decoded, sha: json.sha };
}

export async function putGitHubFile(
  gh: GitHubSyncSettings,
  path: string,
  content: string,
  message: string,
  sha?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const body: Record<string, unknown> = {
    message,
    content: utf8ToBase64(content),
    branch: gh.branch.trim() || DEFAULT_GITHUB_BRANCH,
  };
  if (sha) {
    body.sha = sha;
  }

  const res = await fetchImpl(contentsUrl(gh, path), {
    method: 'PUT',
    headers: githubHeaders(gh.token),
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: createTimeoutSignal(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new GitHubApiError(
      res.status,
      res.status === 409
        ? 'Skráin breyttist á GitHub á sama tíma. Reyndu að sækja nýjustu útgáfu.'
        : res.status === 401 || res.status === 403
          ? 'GitHub-lykill (PAT) hefur ekki skrifaðgang (Contents: Read and write).'
          : `GitHub-villa (${res.status}) við að vista ${path}: ${errText.slice(0, 140)}`,
    );
  }
  const json = (await res.json()) as { content?: { sha?: string } };
  return json.content?.sha ?? '';
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function pullAllHealthData(
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<HealthCacheRecord> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;

  const [garminFile, weightsFile, summariesFile, configFile, storyFile] =
    await Promise.all([
      getGitHubFile(gh, 'data/garmin.json', fetchImpl, { raw: true }),
      getGitHubFile(gh, 'data/weights.json', fetchImpl),
      getGitHubFile(gh, 'data/summaries.json', fetchImpl, { raw: true }),
      getGitHubFile(gh, 'data/config.json', fetchImpl),
      getGitHubFile(gh, 'docs/saga-min.md', fetchImpl),
    ]);

  const existing = (await database.healthCache.get('main')) ?? getDefaultHealthCache();
  const next: HealthCacheRecord = {
    id: 'main',
    updatedAt: new Date().toISOString(),
    garmin: garminFile
      ? parseJsonSafe<Record<string, GarminDayRecord>>(garminFile.content, existing.garmin)
      : existing.garmin,
    weights: weightsFile
      ? parseJsonSafe<WeightEntry[]>(weightsFile.content, existing.weights)
      : existing.weights,
    summaries: summariesFile
      ? parseJsonSafe<HealthSummaryEntry[]>(summariesFile.content, existing.summaries)
      : existing.summaries,
    config: configFile
      ? parseJsonSafe<RemoteHealthConfig | undefined>(configFile.content, existing.config)
      : existing.config,
    storyMarkdown: storyFile ? storyFile.content : existing.storyMarkdown,
    storySha: storyFile ? storyFile.sha : existing.storySha,
  };

  await database.healthCache.put(next);
  return next;
}

export async function pullHampaData(
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;
  const remoteFile = await getGitHubFile(gh, 'data/hampa.json', fetchImpl);
  if (!remoteFile) {
    return false;
  }
  const parsed = parseAndValidateBackup(remoteFile.content);
  if (!parsed.ok) {
    throw new Error(
      `Gat ekki lesið fjarlægt afrit (data/hampa.json): ${parsed.error}`,
    );
  }
  await restoreBackup(database, parsed.backup, 'merge');
  return true;
}

const DIRTY_STORAGE_KEY = 'hampa-sync-dirty';

export function markLocalDirty(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DIRTY_STORAGE_KEY, '1');
    }
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function clearLocalDirty(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DIRTY_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function hasPendingLocalChanges(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(DIRTY_STORAGE_KEY) === '1';
    }
  } catch {
    // ignore
  }
  return false;
}

const pushLocks = new WeakMap<
  HampaDB,
  { inFlight: Promise<{ syncedAt: string }> | null; queued: boolean }
>();

function getPushState(database: HampaDB) {
  let state = pushLocks.get(database);
  if (!state) {
    state = { inFlight: null, queued: false };
    pushLocks.set(database, state);
  }
  return state;
}

async function executePushHampaData(
  database: HampaDB,
  fetchImpl: typeof fetch,
): Promise<{ syncedAt: string }> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;

  const attempt = async () => {
    const remoteFile = await getGitHubFile(gh, 'data/hampa.json', fetchImpl);
    if (remoteFile) {
      const parsed = parseAndValidateBackup(remoteFile.content);
      if (!parsed.ok) {
        throw new Error(
          `Hætti við samstillingu til að vernda fjarlæg gögn (data/hampa.json): ${parsed.error}`,
        );
      }
      await restoreBackup(database, parsed.backup, 'merge');
    }
    const mergedBackup = await exportBackup(database);
    const json = JSON.stringify(mergedBackup, null, 2);
    await putGitHubFile(
      gh,
      'data/hampa.json',
      json,
      `chore(hampa): sync ${mergedBackup.exportedAt.slice(0, 16)}`,
      remoteFile?.sha,
      fetchImpl,
    );
  };

  try {
    await attempt();
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 409) {
      await attempt();
    } else {
      throw err;
    }
  }

  const syncedAt = new Date().toISOString();
  const latestSettings = await database.settings.get('main');
  if (latestSettings?.github) {
    await database.settings.put({
      ...latestSettings,
      github: {
        ...latestSettings.github,
        lastSyncedAt: syncedAt,
        lastSyncError: undefined,
      },
    });
  }
  if (database === db) {
    clearLocalDirty();
  }
  return { syncedAt };
}

export async function pushHampaData(
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<{ syncedAt: string }> {
  const state = getPushState(database);
  if (state.inFlight) {
    state.queued = true;
    return state.inFlight;
  }

  const run = (async (): Promise<{ syncedAt: string }> => {
    let result: { syncedAt: string };
    do {
      state.queued = false;
      result = await executePushHampaData(database, fetchImpl);
    } while (state.queued);
    return result;
  })();

  state.inFlight = run;
  try {
    return await run;
  } finally {
    state.inFlight = null;
  }
}

export function mergeWeightEntries(
  existing: WeightEntry[],
  incoming: WeightEntry[],
): WeightEntry[] {
  const map = new Map<string, WeightEntry>();
  for (const w of existing) {
    map.set(w.id, w);
  }
  for (const w of incoming) {
    map.set(w.id, w);
  }
  return Array.from(map.values()).sort((a, b) => {
    const cmp = a.dateKey.localeCompare(b.dateKey);
    if (cmp !== 0) return cmp;
    return (a.time ?? '').localeCompare(b.time ?? '');
  });
}

function parseRemoteArrayOrThrow<T>(raw: string, path: string): T[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Hætti við vistun til að vernda ${path}: ógilt JSON.`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Hætti við vistun til að vernda ${path}: gögn eru ekki listi.`);
  }
  return parsed as T[];
}

export async function pushWeights(
  incomingEntries: WeightEntry[],
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<WeightEntry[]> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;

  const attempt = async (): Promise<WeightEntry[]> => {
    const remoteFile = await getGitHubFile(gh, 'data/weights.json', fetchImpl);
    const remoteEntries = remoteFile
      ? parseRemoteArrayOrThrow<WeightEntry>(remoteFile.content, 'data/weights.json')
      : [];
    const merged = mergeWeightEntries(remoteEntries, incomingEntries);
    await putGitHubFile(
      gh,
      'data/weights.json',
      JSON.stringify(merged, null, 2),
      `chore(weights): update (${merged.length} entries)`,
      remoteFile?.sha,
      fetchImpl,
    );
    return merged;
  };

  let merged: WeightEntry[];
  try {
    merged = await attempt();
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 409) {
      merged = await attempt();
    } else {
      throw err;
    }
  }

  const cache = (await database.healthCache.get('main')) ?? getDefaultHealthCache();
  await database.healthCache.put({
    ...cache,
    updatedAt: new Date().toISOString(),
    weights: merged,
  });
  return merged;
}

function parseRemoteConfigOrThrow(raw: string): RemoteHealthConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Hætti við vistun til að vernda data/config.json: ógilt JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Hætti við vistun til að vernda data/config.json: ógilt snið.');
  }
  return parsed as RemoteHealthConfig;
}

export async function pushHealthConfig(
  config: RemoteHealthConfig,
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<RemoteHealthConfig> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;

  const attempt = async (): Promise<RemoteHealthConfig> => {
    const remoteFile = await getGitHubFile(gh, 'data/config.json', fetchImpl);
    const remoteConfig =
      remoteFile && remoteFile.content.trim().length > 0
        ? parseRemoteConfigOrThrow(remoteFile.content)
        : undefined;
    const mergedConfig: RemoteHealthConfig = {
      ...remoteConfig,
      ...config,
      email: {
        ...remoteConfig?.email,
        ...config.email,
        recipient:
          config.email.recipient || remoteConfig?.email?.recipient || '',
      },
      milestones:
        config.milestones.length > 0
          ? config.milestones
          : (remoteConfig?.milestones ?? []),
    };
    await putGitHubFile(
      gh,
      'data/config.json',
      JSON.stringify(mergedConfig, null, 2),
      'chore(config): update digest preferences',
      remoteFile?.sha,
      fetchImpl,
    );
    return mergedConfig;
  };

  let mergedConfig: RemoteHealthConfig;
  try {
    mergedConfig = await attempt();
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 409) {
      mergedConfig = await attempt();
    } else {
      throw err;
    }
  }

  const cache = (await database.healthCache.get('main')) ?? getDefaultHealthCache();
  await database.healthCache.put({
    ...cache,
    updatedAt: new Date().toISOString(),
    config: mergedConfig,
  });
  return mergedConfig;
}

export async function pushStoryMarkdown(
  markdown: string,
  expectedSha: string | undefined,
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sha: string }> {
  const settings = await database.settings.get('main');
  if (!isGitHubSyncConfigured(settings) || !settings?.github) {
    throw new Error('GitHub-samstilling er ekki stillt.');
  }
  const gh = settings.github;
  const remoteFile = await getGitHubFile(gh, 'docs/saga-min.md', fetchImpl);
  if (remoteFile && expectedSha && remoteFile.sha !== expectedSha) {
    throw new GitHubApiError(
      409,
      'Saga mín var uppfærð annars staðar (t.d. á GitHub). Endurhladdu fyrst áður en þú vistar.',
    );
  }
  const newSha = await putGitHubFile(
    gh,
    'docs/saga-min.md',
    markdown,
    'docs: update Saga mín from HAMpa',
    remoteFile?.sha ?? expectedSha,
    fetchImpl,
  );
  const cache = (await database.healthCache.get('main')) ?? getDefaultHealthCache();
  await database.healthCache.put({
    ...cache,
    updatedAt: new Date().toISOString(),
    storyMarkdown: markdown,
    storySha: newSha,
  });
  return { sha: newSha };
}

export async function syncAllWithGitHub(
  database: HampaDB = db,
  fetchImpl: typeof fetch = fetch,
): Promise<{ syncedAt: string; cache: HealthCacheRecord }> {
  const { syncedAt } = await pushHampaData(database, fetchImpl);
  const cache = await pullAllHealthData(database, fetchImpl);
  return { syncedAt, cache };
}

export function parseLocaleNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim().replace(/[\u00a0\s]/g, '');
  if (!cleaned) return undefined;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator.
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      // European: 1.234,5 -> 1234.5
      cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
    } else {
      // US/UK: -3,100.4 -> -3100.4
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Single comma with 1-2 trailing digits (or non-thousand pattern) -> decimal
    if (/^-?\d+,\d{1,2}$/.test(cleaned) || cleaned.split(',').length === 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      // Multiple dots: thousands separators, e.g. 1.234.567
      cleaned = parts.join('');
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

function isValidCalendarDate(yyyy: number, mm: number, dd: number): boolean {
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
  const check = new Date(yyyy, mm - 1, dd, 12, 0, 0, 0);
  return (
    check.getFullYear() === yyyy &&
    check.getMonth() === mm - 1 &&
    check.getDate() === dd
  );
}

/**
 * Pure parser for Beurer HealthManager Pro CSV exports.
 * Supports `DD/MM/YYYY;HH:MM;kg;BMI;Body fat;Water;Muscles;Bone;...`
 */
export function parseHealthManagerProCsv(rawCsv: string): WeightEntry[] {
  const text = rawCsv.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const entries: WeightEntry[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split(';');
    if (cols.length < 3) continue;

    const dateMatch = cols[0].trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!dateMatch) continue;
    const [, dd, mm, yyyy] = dateMatch;
    if (!isValidCalendarDate(Number(yyyy), Number(mm), Number(dd))) continue;
    const dateKey = `${yyyy}-${mm}-${dd}`;

    const timeRaw = (cols[1] ?? '').trim();
    const timeMatch = timeRaw.match(/^(\d{1,2}):(\d{2})$/);
    const time = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : undefined;
    const idTime = time ? time.replace(':', '') : '0000';

    const kg = parseLocaleNumber(cols[2]);
    if (kg === undefined || kg <= 20 || kg >= 300) continue;

    const bmi = parseLocaleNumber(cols[3]);
    const bodyFat = parseLocaleNumber(cols[4]);
    const water = parseLocaleNumber(cols[5]);
    const muscle = parseLocaleNumber(cols[6]);
    const bone = parseLocaleNumber(cols[7]);

    entries.push({
      id: `beurer-${dateKey}-${idTime}`,
      dateKey,
      kg: Math.round(kg * 10) / 10,
      source: 'beurer',
      ...(time ? { time } : {}),
      ...(bmi !== undefined ? { bmi: Math.round(bmi * 10) / 10 } : {}),
      ...(bodyFat !== undefined ? { bodyFat: Math.round(bodyFat * 10) / 10 } : {}),
      ...(water !== undefined ? { water: Math.round(water * 10) / 10 } : {}),
      ...(muscle !== undefined ? { muscle: Math.round(muscle * 10) / 10 } : {}),
      ...(bone !== undefined ? { bone: Math.round(bone * 10) / 10 } : {}),
    });
  }

  return mergeWeightEntries([], entries);
}

let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleAutoSync(database: HampaDB = db): void {
  if (database === db) {
    markLocalDirty();
  }
  if (typeof window === 'undefined') return;
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
  }
  autoSyncTimer = setTimeout(async () => {
    try {
      const settings = await database.settings.get('main');
      if (!settings?.github?.autoSync || !isGitHubSyncConfigured(settings)) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      await pushHampaData(database);
    } catch (err) {
      try {
        const latest = await database.settings.get('main');
        if (latest?.github) {
          await database.settings.put({
            ...latest,
            github: {
              ...latest.github,
              lastSyncError:
                err instanceof Error ? err.message : 'Villa við sjálfvirka samstillingu.',
            },
          });
        }
      } catch {
        // ignore nested error
      }
    }
  }, 2500);
}
