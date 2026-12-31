export type ThoughtRecordStatus = 'draft' | 'incomplete' | 'completed';

export interface TagGroupMap {
  tema: string[];
  folk: string[];
  stadur: string[];
}

export interface EmotionEntry {
  id: string;
  emotionId: string;
  intensityBefore: number;
  intensityAfter?: number;
}

export interface AutomaticThought {
  id: string;
  text: string;
  groupId: string;
  linkedEmotionId?: string;
}

export interface ThoughtGroup {
  id: string;
  beliefBefore: number;
  beliefAfter?: number;
  distortionIds: string[];
  promptAnswers: Record<string, string>;
  balancedThought: string;
}

export type WeatherCondition =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'sleet'
  | 'snow'
  | 'storm'
  | 'windy';

export interface WeatherSnapshot {
  condition: WeatherCondition;
  tempC: number;
  windMs?: number;
  wmoCode?: number;
  isDay?: boolean;
  fetchedAt: string;
}

export interface ThoughtRecord {
  id: string;
  dateKey: string;
  createdAt: string;
  updatedAt: string;
  status: ThoughtRecordStatus;
  reappraisalSkipped?: boolean;
  weather?: WeatherSnapshot;
  situation: {
    title?: string;
    description: string;
    tags: string[];
    tagGroups?: TagGroupMap;
  };
  emotions: EmotionEntry[];
  thoughts: AutomaticThought[];
  thoughtGroups: ThoughtGroup[];
}

export interface QuickMoodEmotion {
  id: string;
  emotionId: string;
  intensity: number;
}

export interface QuickMoodEntry {
  id: string;
  dateKey: string;
  createdAt: string;
  updatedAt: string;
  emotions: QuickMoodEmotion[];
  note: string;
  weather?: WeatherSnapshot;
}

export type HabitPeriod = 'morning' | 'evening';

export interface DiaryMorning {
  sleepHours?: number;
  sleepQuality?: number;
  energy?: number;
  mood?: number;
  gratitude?: string;
  habits?: DiaryHabitCheck[];
}

export interface DiaryHabitCheck {
  habitId: string;
  label: string;
  answer: boolean | null;
  skipped?: boolean;
}

export type LevelRating = 'litid' | 'midlungs' | 'mikid';

export interface DiaryEvening {
  mood?: number;
  interest?: number;
  eveningPhone?: LevelRating;
  eveningEating?: LevelRating;
  foodAndDrink?: string;
  steps?: number;
  habits: DiaryHabitCheck[];
}

export interface DiaryEntry {
  dateKey: string;
  updatedAt: string;
  weather?: WeatherSnapshot;
  morning?: DiaryMorning;
  evening?: DiaryEvening;
}

export interface HabitAutoRule {
  metric: 'steps' | 'sleep_hrs';
  minValue: number;
}

export interface EveningHabitDef {
  id: string;
  label: string;
  active: boolean;
  period?: HabitPeriod;
  autoRule?: HabitAutoRule;
}

export type ThemePreference = 'auto' | 'system' | 'light' | 'dark';

export interface GitHubSyncSettings {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  lastSyncError?: string;
}

export type DeletionEntityKind =
  | 'thoughtRecords'
  | 'quickMoods'
  | 'diaryEntries';

export interface DeletionTombstone {
  id: string; // `${kind}:${entityId}`
  kind: DeletionEntityKind;
  entityId: string;
  deletedAt: string;
}

export interface AppSettings {
  id: 'main';
  updatedAt?: string;
  theme: ThemePreference;
  privacyBlur?: boolean;
  gentleView?: boolean;
  autoWeather?: boolean;
  customTags: string[];
  hiddenDefaultTags: string[];
  groupedCustomTags?: TagGroupMap;
  groupedHiddenTags?: TagGroupMap;
  eveningHabits: EveningHabitDef[];
  github?: GitHubSyncSettings;
}

export interface HampaBackupV1 {
  app: 'HAMpa';
  schemaVersion: 1 | 2;
  exportedAt: string;
  data: {
    thoughtRecords: ThoughtRecord[];
    quickMoods: QuickMoodEntry[];
    diaryEntries: DiaryEntry[];
    settings: AppSettings;
    tombstones?: DeletionTombstone[];
  };
}

export interface GarminDayRecord {
  steps?: number;
  distance_km?: number;
  active_kcal?: number;
  sleep_hrs?: number;
  deep_hrs?: number;
  rem_hrs?: number;
  resting_hr?: number;
  sleep_score?: number;
  hrv_ms?: number;
  avg_stress?: number;
  bb_high?: number;
  bb_low?: number;
  weight_kg?: number;
  activities?: string;
}

export interface WeightEntry {
  id: string;
  dateKey: string;
  kg: number;
  source: 'beurer' | 'manual' | 'garmin';
  time?: string;
  bmi?: number;
  bodyFat?: number;
  water?: number;
  muscle?: number;
  bone?: number;
}

export interface HealthSummaryEntry {
  id: string;
  dateKey: string;
  type: 'morning' | 'evening';
  createdAt: string;
  headline: string;
  evaluation?: string;
  recommendations?: string[];
  bodyMarkdown?: string;
}

export interface HealthMilestone {
  dateKey: string;
  label: string;
  type?: string;
}

export interface RemoteHealthConfig {
  email: {
    recipient: string;
    morningEnabled: boolean;
    eveningEnabled: boolean;
    morningTime: string;
    eveningTime: string;
    timezone: string;
  };
  milestones: HealthMilestone[];
}

export interface HealthCacheRecord {
  id: 'main';
  updatedAt?: string;
  garmin: Record<string, GarminDayRecord>;
  weights: WeightEntry[];
  summaries: HealthSummaryEntry[];
  config?: RemoteHealthConfig;
  storyMarkdown?: string;
  storySha?: string;
}
