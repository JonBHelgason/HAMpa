import type { HabitAutoRule, HabitPeriod, TagGroupMap } from '../db/schema';

export type TagGroupId = keyof TagGroupMap;

export interface TagGroupDef {
  id: TagGroupId;
  title: string;
  items: string[];
}

export const TAG_GROUPS: TagGroupDef[] = [
  {
    id: 'tema',
    title: 'Þema',
    items: ['Vinna', 'Hvíld', 'Hreyfing', 'Matur', 'Svefn', 'Heilsa', 'Fjármál', 'Álag'],
  },
  {
    id: 'folk',
    title: 'Fólk',
    items: ['Ein/n', 'Fjölskylda', 'Vinir', 'Vinnufélagar', 'Félagslíf'],
  },
  {
    id: 'stadur',
    title: 'Staður',
    items: ['Heima', 'Vinna', 'Úti', 'Í bíl', 'Heimili'],
  },
];

export const DEFAULT_TAGS: string[] = Array.from(
  new Set(TAG_GROUPS.flatMap((g) => g.items)),
);

export function createEmptyTagGroups(): TagGroupMap {
  return { tema: [], folk: [], stadur: [] };
}

export function flattenTagGroups(groups?: TagGroupMap): string[] {
  if (!groups) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of ['tema', 'folk', 'stadur'] as TagGroupId[]) {
    for (const raw of groups[key] ?? []) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(trimmed);
      }
    }
  }
  return out;
}

export interface DefaultHabitTemplate {
  id: string;
  label: string;
  period?: HabitPeriod;
  autoRule?: HabitAutoRule;
}

export const DEFAULT_EVENING_HABITS: DefaultHabitTemplate[] = [
  { id: 'habit-utivera', label: 'Útivera / hreyfing', period: 'evening' },
  { id: 'habit-hvild', label: 'Gaf mér stund til hvíldar', period: 'evening' },
  { id: 'habit-gott', label: 'Gerði eitthvað gott fyrir sjálfan mig', period: 'evening' },
];

export const ENERGY_SCALES: Record<number, string> = {
  1: 'Mjög lítil',
  2: 'Lítil',
  3: 'Í meðallagi',
  4: 'Góð',
  5: 'Mjög góð',
};

export const MOOD_SCALES: Record<number, string> = {
  1: 'Mjög þung',
  2: 'Þung',
  3: 'Hlutlaus',
  4: 'Góð',
  5: 'Mjög góð',
};

export const INTEREST_SCALES: Record<number, string> = {
  1: 'Mjög lítill',
  2: 'Lítill',
  3: 'Í meðallagi',
  4: 'Góður',
  5: 'Mjög góður',
};

export const LEVEL_LABELS: Record<'litid' | 'midlungs' | 'mikid', string> = {
  litid: 'Lítið',
  midlungs: 'Miðlungs',
  mikid: 'Mikið',
};

export const RECOMMENDED_MORNING_HABITS: DefaultHabitTemplate[] = [
  {
    id: 'habit-sleep-7h',
    label: '7+ klst. svefn',
    period: 'morning',
    autoRule: { metric: 'sleep_hrs', minValue: 7 },
  },
  { id: 'habit-lyf-dvit', label: 'Lyf og D-vítamín', period: 'morning' },
  { id: 'habit-vatn-morgun', label: 'Vatn að morgni', period: 'morning' },
  { id: 'habit-morgunhreyfing', label: 'Morgunhreyfing / teygjur', period: 'morning' },
];

export const RECOMMENDED_EVENING_HABITS: DefaultHabitTemplate[] = [
  {
    id: 'habit-steps-8k',
    label: '8.000+ skref',
    period: 'evening',
    autoRule: { metric: 'steps', minValue: 8000 },
  },
  { id: 'habit-utivera', label: 'Útivera / hreyfing', period: 'evening' },
  { id: 'habit-kvoldrutina', label: 'Lagði símann frá mér í tæka tíð', period: 'evening' },
];

export const RECOMMENDED_HEALTH_HABITS: DefaultHabitTemplate[] = [
  ...RECOMMENDED_MORNING_HABITS,
  ...RECOMMENDED_EVENING_HABITS,
];
