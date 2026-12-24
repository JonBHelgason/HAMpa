export type CoreEmotionId =
  | 'otti'
  | 'reidi'
  | 'vidbjodur'
  | 'depurd'
  | 'hamingja'
  | 'undrun'
  | 'skomm';

export interface OuterEmotion {
  id: string;
  label: string;
}

export interface MiddleEmotion {
  id: string;
  label: string;
  outer: OuterEmotion[];
}

export interface CoreEmotion {
  id: CoreEmotionId;
  label: string;
  wheelFill: string;
  ringColor: string;
  darkFill: string;
  middle: MiddleEmotion[];
}

export interface EmotionNode {
  id: string;
  label: string;
  level: 1 | 2 | 3;
  coreId: CoreEmotionId;
  middleId?: string;
  pathLabels: string[];
  wheelFill: string;
  ringColor: string;
  darkFill: string;
}

function makeMiddle(
  coreId: CoreEmotionId,
  midSlug: string,
  label: string,
  outerItems: Array<[string, string]>,
): MiddleEmotion {
  const middleId = `${coreId}.${midSlug}`;
  return {
    id: middleId,
    label,
    outer: outerItems.map(([slug, outerLabel]) => ({
      id: `${middleId}.${slug}`,
      label: outerLabel,
    })),
  };
}

/**
 * Exact 3-ring emotion taxonomy and color palette from TilfHjol.jpg,
 * ordered clockwise from 12 o'clock.
 */
export const CORE_EMOTIONS: CoreEmotion[] = [
  {
    id: 'otti',
    label: 'Ótti',
    wheelFill: '#FBE0A8',
    ringColor: '#E59A2E',
    darkFill: '#6B4C1D',
    middle: [
      makeMiddle('otti', 'hraedsla', 'Hræðsla', [
        ['skelfing', 'Skelfing'],
        ['beygur', 'Beygur'],
      ]),
      makeMiddle('otti', 'kvidi', 'Kvíði', [
        ['oroi', 'Órói'],
        ['ahyggjur', 'Áhyggjur'],
      ]),
      makeMiddle('otti', 'ognun', 'Ógnun', [
        ['ooryggi', 'Óöryggi'],
        ['skelkun', 'Skelkun'],
      ]),
      makeMiddle('otti', 'alag', 'Álag', [
        ['taugaveiklun', 'Taugaveiklun'],
        ['streita', 'Streita'],
      ]),
    ],
  },
  {
    id: 'reidi',
    label: 'Reiði',
    wheelFill: '#FAC8DE',
    ringColor: '#DC5B94',
    darkFill: '#6E2B4A',
    middle: [
      makeMiddle('reidi', 'vonbrigdi', 'Vonbrigði', [
        ['sar', 'Sár'],
        ['modgun', 'Móðgun'],
      ]),
      makeMiddle('reidi', 'ofund', 'Öfund', [
        ['afbrydisemi', 'Afbrýðisemi'],
        ['ofundsyki', 'Öfundsýki'],
      ]),
      makeMiddle('reidi', 'arasargirni', 'Árásargirni', [
        ['braedi', 'Bræði'],
        ['aesingur', 'Æsingur'],
      ]),
      makeMiddle('reidi', 'pirringur', 'Pirringur', [
        ['skapstyggd', 'Skapstyggð'],
        ['ergelsi', 'Ergelsi'],
      ]),
      makeMiddle('reidi', 'oanaegja', 'Óánægja', [
        ['gremja', 'Gremja'],
        ['biturd', 'Biturð'],
        ['hneykslun', 'Hneykslun'],
      ]),
      makeMiddle('reidi', 'vanthoknun', 'Vanþóknun', [
        ['fyrirlitning', 'Fyrirlitning'],
        ['domharka', 'Dómharka'],
      ]),
    ],
  },
  {
    id: 'vidbjodur',
    label: 'Viðbjóður',
    wheelFill: '#CFCFCF',
    ringColor: '#80858E',
    darkFill: '#4A4E55',
    middle: [
      makeMiddle('vidbjodur', 'andud', 'Andúð', [
        ['andstyggd', 'Andstyggð'],
        ['fyrirlitning', 'Fyrirlitning'],
      ]),
      makeMiddle('vidbjodur', 'mislika', 'Mislíka', [
        ['bloskra', 'Blöskra'],
        ['hatur', 'Hatur'],
      ]),
      makeMiddle('vidbjodur', 'vidurstyggd', 'Viðurstyggð', [
        ['kligja', 'Klígja'],
        ['obeit', 'Óbeit'],
        ['onot', 'Ónot'],
        ['oged', 'Ógeð'],
      ]),
    ],
  },
  {
    id: 'depurd',
    label: 'Depurð',
    wheelFill: '#5AB7E6',
    ringColor: '#2491CC',
    darkFill: '#1B5678',
    middle: [
      makeMiddle('depurd', 'leidi', 'Leiði', [
        ['ahugaleysi', 'Áhugaleysi'],
        ['einmanaleiki', 'Einmanaleiki'],
        ['minnimattarkennd', 'Minnimáttarkennd'],
        ['dodi', 'Doði'],
      ]),
      makeMiddle('depurd', 'sorg', 'Sorg', [
        ['soknudur', 'Söknuður'],
        ['hryggd', 'Hryggð'],
      ]),
      makeMiddle('depurd', 'orvaenting', 'Örvænting', [
        ['vonleysi', 'Vonleysi'],
        ['hjalparleysi', 'Hjálparleysi'],
      ]),
      makeMiddle('depurd', 'thjaning', 'Þjáning', [
        ['bol', 'Böl'],
        ['kvol', 'Kvöl'],
      ]),
      makeMiddle('depurd', 'throttleysi', 'Þróttleysi', [
        ['angist', 'Angist'],
        ['dugleysi', 'Dugleysi'],
        ['slen', 'Slen'],
      ]),
    ],
  },
  {
    id: 'hamingja',
    label: 'Hamingja',
    wheelFill: '#FCF5B0',
    ringColor: '#D6B129',
    darkFill: '#695817',
    middle: [
      makeMiddle('hamingja', 'bjartsyni', 'Bjartsýni', [
        ['von', 'Von'],
        ['eftirvaenting', 'Eftirvænting'],
      ]),
      makeMiddle('hamingja', 'samkennd', 'Samkennd', [
        ['innileiki', 'Innileiki'],
        ['godvild', 'Góðvild'],
      ]),
      makeMiddle('hamingja', 'traust', 'Traust', [
        ['thakklaeti', 'Þakklæti'],
        ['ast', 'Ást'],
      ]),
      makeMiddle('hamingja', 'kraftur', 'Kraftur', [
        ['skopun', 'Sköpun'],
        ['hugrekki', 'Hugrekki'],
      ]),
      makeMiddle('hamingja', 'vidurkenning', 'Viðurkenning', [
        ['stadfesta', 'Staðfesta'],
        ['samthykki', 'Samþykki'],
      ]),
      makeMiddle('hamingja', 'stolt', 'Stolt', [
        ['hreykni', 'Hreykni'],
        ['sjalfstraust', 'Sjálfstraust'],
      ]),
      makeMiddle('hamingja', 'ahugi', 'Áhugi', [
        ['hrifning', 'Hrifning'],
        ['forvitni', 'Forvitni'],
      ]),
      makeMiddle('hamingja', 'ro', 'Ró', [
        ['satt', 'Sátt'],
        ['thakklaeti', 'Þakklæti'],
      ]),
      makeMiddle('hamingja', 'anaegja', 'Ánægja', [
        ['katina', 'Kátína'],
        ['gledi', 'Gleði'],
      ]),
    ],
  },
  {
    id: 'undrun',
    label: 'Undrun',
    wheelFill: '#DCD8F7',
    ringColor: '#8173CE',
    darkFill: '#453D78',
    middle: [
      makeMiddle('undrun', 'spenna', 'Spenna', [
        ['kappsemi', 'Kappsemi'],
        ['akefd', 'Ákefð'],
      ]),
      makeMiddle('undrun', 'agndofa', 'Agndofa', [
        ['hneykslun', 'Hneykslun'],
        ['furda', 'Furða'],
      ]),
      makeMiddle('undrun', 'radaleysi', 'Ráðaleysi', [
        ['ringlun', 'Ringlun'],
        ['svekkelsi', 'Svekkelsi'],
      ]),
      makeMiddle('undrun', 'hissa', 'Hissa', [
        ['vonbrigdi', 'Vonbrigði'],
        ['forvida', 'Forviða'],
      ]),
    ],
  },
  {
    id: 'skomm',
    label: 'Skömm',
    wheelFill: '#C9F2BE',
    ringColor: '#56AB4B',
    darkFill: '#2E5E28',
    middle: [
      makeMiddle('skomm', 'nidurlaeging', 'Niðurlæging', [
        ['feimni', 'Feimni'],
        ['sman', 'Smán'],
        ['minnimattarkennd', 'Minnimáttarkennd'],
        ['hofnun', 'Höfnun'],
        ['vandraedalegt', 'Vandræðalegt'],
      ]),
      makeMiddle('skomm', 'sektarkennd', 'Sektarkennd', [
        ['samviskubit', 'Samviskubit'],
      ]),
      makeMiddle('skomm', 'idrun', 'Iðrun', [
        ['audmykt', 'Auðmýkt'],
        ['skammast', 'Skammast'],
        ['eftirsja', 'Eftirsjá'],
      ]),
    ],
  },
];

export const ALL_EMOTION_NODES: EmotionNode[] = (() => {
  const nodes: EmotionNode[] = [];
  for (const core of CORE_EMOTIONS) {
    nodes.push({
      id: core.id,
      label: core.label,
      level: 1,
      coreId: core.id,
      pathLabels: [core.label],
      wheelFill: core.wheelFill,
      ringColor: core.ringColor,
      darkFill: core.darkFill,
    });
    for (const mid of core.middle) {
      nodes.push({
        id: mid.id,
        label: mid.label,
        level: 2,
        coreId: core.id,
        middleId: mid.id,
        pathLabels: [core.label, mid.label],
        wheelFill: core.wheelFill,
        ringColor: core.ringColor,
        darkFill: core.darkFill,
      });
      for (const out of mid.outer) {
        nodes.push({
          id: out.id,
          label: out.label,
          level: 3,
          coreId: core.id,
          middleId: mid.id,
          pathLabels: [core.label, mid.label, out.label],
          wheelFill: core.wheelFill,
          ringColor: core.ringColor,
          darkFill: core.darkFill,
        });
      }
    }
  }
  return nodes;
})();

const CORE_MAP = new Map<CoreEmotionId, CoreEmotion>(
  CORE_EMOTIONS.map((c) => [c.id, c]),
);
const NODE_MAP = new Map<string, EmotionNode>(
  ALL_EMOTION_NODES.map((n) => [n.id, n]),
);

export function getCoreEmotion(coreId: CoreEmotionId): CoreEmotion | undefined {
  return CORE_MAP.get(coreId);
}

export function getEmotionById(id: string): EmotionNode | undefined {
  return NODE_MAP.get(id);
}

/** Normalize Icelandic text for accent-insensitive search. */
export function normalizeIcelandic(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('á', 'a')
    .replaceAll('ð', 'd')
    .replaceAll('é', 'e')
    .replaceAll('í', 'i')
    .replaceAll('ó', 'o')
    .replaceAll('ú', 'u')
    .replaceAll('ý', 'y')
    .replaceAll('þ', 'th')
    .replaceAll('æ', 'ae')
    .replaceAll('ö', 'o')
    .trim();
}

export function searchEmotions(query: string): EmotionNode[] {
  const norm = normalizeIcelandic(query);
  if (!norm) return ALL_EMOTION_NODES;
  return ALL_EMOTION_NODES.filter(
    (node) =>
      normalizeIcelandic(node.label).includes(norm) ||
      node.pathLabels.some((p) => normalizeIcelandic(p).includes(norm)),
  );
}

export type MoodQuadrantId = 'rautt' | 'gult' | 'blatt' | 'graent';

export interface MoodMeterWord {
  id: string;
  label: string;
  quadrantId: MoodQuadrantId;
  color: string;
  wheelFill: string;
  darkFill: string;
}

export interface MoodMeterQuadrant {
  id: MoodQuadrantId;
  color: string;
  wheelFill: string;
  darkFill: string;
  title: string;
  sub: string;
  words: MoodMeterWord[];
}

function makeQuadSlug(label: string): string {
  return normalizeIcelandic(label)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const RAW_MOOD_QUADRANTS: Array<{
  id: MoodQuadrantId;
  color: string;
  wheelFill: string;
  darkFill: string;
  title: string;
  sub: string;
  words: string[];
}> = [
  {
    id: 'rautt',
    color: '#e8645f',
    wheelFill: '#FAD1CF',
    darkFill: '#6B2A27',
    title: 'Mikil orka',
    sub: 'óþægilegt',
    words: [
      'Bræði', 'Skelfing', 'Streita', 'Taugatitringur', 'Áfall',
      'Heift', 'Ofsareiði', 'Gremja', 'Spenna', 'Orðleysi',
      'Sjóðandi reiði', 'Hræðsla', 'Reiði', 'Taugaóstyrkur', 'Eirðarleysi',
      'Kvíði', 'Uggur', 'Áhyggjur', 'Ergelsi', 'Pirringur',
      'Viðbjóður', 'Hugarangur', 'Hugarvíl', 'Óróleiki', 'Fýla',
    ],
  },
  {
    id: 'gult',
    color: '#f4c542',
    wheelFill: '#FDF0BF',
    darkFill: '#695317',
    title: 'Mikil orka',
    sub: 'þægilegt',
    words: [
      'Undrun', 'Léttleiki', 'Hátíðarskap', 'Hrifningarvíma', 'Alsæla',
      'Ofurorka', 'Kátína', 'Hvatning', 'Innblástur', 'Fögnuður',
      'Orka', 'Fjör', 'Spenningur', 'Bjartsýni', 'Eldmóður',
      'Ánægja', 'Einbeiting', 'Gleði', 'Stolt', 'Hrifning',
      'Notalegheit', 'Kæti', 'Von', 'Leikgleði', 'Sæla',
    ],
  },
  {
    id: 'blatt',
    color: '#5bb8ea',
    wheelFill: '#CBEAFA',
    darkFill: '#1B4F6B',
    title: 'Lítil orka',
    sub: 'óþægilegt',
    words: [
      'Ógeð', 'Dapurleiki', 'Vonbrigði', 'Depurð', 'Áhugaleysi',
      'Svartsýni', 'Önuglyndi', 'Hugfall', 'Sorg', 'Leiði',
      'Firring', 'Volæði', 'Einmanaleiki', 'Kjarkleysi', 'Þreyta',
      'Hryggð', 'Þunglyndi', 'Fúllyndi', 'Örmögnun', 'Slen',
      'Örvænting', 'Vonleysi', 'Auðn', 'Uppgefni', 'Þróttleysi',
    ],
  },
  {
    id: 'graent',
    color: '#7cc470',
    wheelFill: '#D5F0D0',
    darkFill: '#2C5926',
    title: 'Lítil orka',
    sub: 'þægilegt',
    words: [
      'Náðugheit', 'Léttlyndi', 'Sátt', 'Ást', 'Lífsfylling',
      'Ró', 'Öryggi', 'Fullsæla', 'Þakklæti', 'Hrærsla',
      'Slökun', 'Afslöppun', 'Hvíld', 'Blessun', 'Jafnvægi',
      'Mildi', 'Íhugun', 'Friður', 'Vellíðan', 'Áhyggjuleysi',
      'Syfja', 'Værukærð', 'Kyrrð', 'Hlýja', 'Æðruleysi',
    ],
  },
];

export const MOOD_METER_QUADRANTS: MoodMeterQuadrant[] = RAW_MOOD_QUADRANTS.map(
  (q) => ({
    id: q.id,
    color: q.color,
    wheelFill: q.wheelFill,
    darkFill: q.darkFill,
    title: q.title,
    sub: q.sub,
    words: q.words.map((label) => ({
      id: `quad.${q.id}.${makeQuadSlug(label)}`,
      label,
      quadrantId: q.id,
      color: q.color,
      wheelFill: q.wheelFill,
      darkFill: q.darkFill,
    })),
  }),
);

const QUAD_WORD_MAP = new Map<string, MoodMeterWord>();
const QUAD_MAP = new Map<MoodQuadrantId, MoodMeterQuadrant>();
for (const q of MOOD_METER_QUADRANTS) {
  QUAD_MAP.set(q.id, q);
  for (const w of q.words) {
    QUAD_WORD_MAP.set(w.id, w);
  }
}

export const FREE_EMOTION_COLOR = '#9aa5b1';
export const FREE_EMOTION_FILL = '#e5e9ed';

export interface ResolvedEmotionDisplay {
  id: string;
  label: string;
  ringColor: string;
  wheelFill: string;
  darkFill: string;
  /** Group key for day rings / summaries (coreId, quadrant id, or 'custom'). */
  groupKey: string;
  groupLabel: string;
  pathLabels: string[];
  source: 'wheel' | 'mood-meter' | 'custom';
}

export function normalizeIntensityTo10(value: number): number {
  if (!Number.isFinite(value)) return 5;
  if (value > 10) {
    return Math.max(1, Math.min(10, Math.round(value / 10)));
  }
  return Math.max(1, Math.min(10, Math.round(value)));
}

export function makeCustomEmotionId(word: string): string {
  return `custom:${word.trim()}`;
}

export function resolveEmotionDisplay(emotionId: string): ResolvedEmotionDisplay {
  const wheelNode = NODE_MAP.get(emotionId);
  if (wheelNode) {
    const core = CORE_MAP.get(wheelNode.coreId);
    return {
      id: wheelNode.id,
      label: wheelNode.label,
      ringColor: wheelNode.ringColor,
      wheelFill: wheelNode.wheelFill,
      darkFill: wheelNode.darkFill,
      groupKey: wheelNode.coreId,
      groupLabel: core?.label ?? wheelNode.label,
      pathLabels: wheelNode.pathLabels,
      source: 'wheel',
    };
  }

  const quadWord = QUAD_WORD_MAP.get(emotionId);
  if (quadWord) {
    const quad = QUAD_MAP.get(quadWord.quadrantId);
    return {
      id: quadWord.id,
      label: quadWord.label,
      ringColor: quadWord.color,
      wheelFill: quadWord.wheelFill,
      darkFill: quadWord.darkFill,
      groupKey: `quad.${quadWord.quadrantId}`,
      groupLabel: quad ? `${quad.title} · ${quad.sub}` : quadWord.quadrantId,
      pathLabels: quad ? [quad.title, quad.sub, quadWord.label] : [quadWord.label],
      source: 'mood-meter',
    };
  }

  if (emotionId.startsWith('custom:')) {
    const label = emotionId.slice('custom:'.length).trim() || emotionId;
    return {
      id: emotionId,
      label,
      ringColor: FREE_EMOTION_COLOR,
      wheelFill: FREE_EMOTION_FILL,
      darkFill: '#3b4249',
      groupKey: 'custom',
      groupLabel: 'Eigið orð',
      pathLabels: ['Eigið orð', label],
      source: 'custom',
    };
  }

  return {
    id: emotionId,
    label: emotionId,
    ringColor: FREE_EMOTION_COLOR,
    wheelFill: FREE_EMOTION_FILL,
    darkFill: '#3b4249',
    groupKey: 'custom',
    groupLabel: 'Tilfinning',
    pathLabels: [emotionId],
    source: 'custom',
  };
}

export function searchAllEmotions(query: string): ResolvedEmotionDisplay[] {
  const norm = normalizeIcelandic(query);
  const wheelHits = searchEmotions(query).map((n) => resolveEmotionDisplay(n.id));
  const seenLabels = new Set(wheelHits.map((h) => normalizeIcelandic(h.label)));
  const quadHits: ResolvedEmotionDisplay[] = [];

  for (const q of MOOD_METER_QUADRANTS) {
    for (const w of q.words) {
      const wNorm = normalizeIcelandic(w.label);
      if (seenLabels.has(wNorm)) continue;
      if (
        !norm ||
        wNorm.includes(norm) ||
        normalizeIcelandic(q.title).includes(norm) ||
        normalizeIcelandic(q.sub).includes(norm)
      ) {
        seenLabels.add(wNorm);
        quadHits.push(resolveEmotionDisplay(w.id));
      }
    }
  }

  return [...wheelHits, ...quadHits];
}

