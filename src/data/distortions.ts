export type DistortionIconName =
  | 'contrast'
  | 'scale'
  | 'infinity'
  | 'filter'
  | 'heart-pulse'
  | 'trending-down'
  | 'message-question'
  | 'telescope'
  | 'gavel'
  | 'tag'
  | 'flame'
  | 'crosshair'
  | 'maximize';

export interface CognitiveDistortion {
  id: string;
  name: string;
  shortDescription: string;
  example: string;
  icon: DistortionIconName;
  color: string;
}

export const COGNITIVE_DISTORTIONS: CognitiveDistortion[] = [
  {
    id: 'osangjarn-samanburdur',
    name: 'Ósanngjarn samanburður',
    shortDescription:
      'Að bera sig saman við óraunhæfa staðla eða aðra á ósanngjarnan hátt og dæma sig út frá því.',
    example:
      '„Allir aðrir virðast hafa fulla stjórn á lífinu, ég ætti að vera kominn miklu lengra.“',
    icon: 'scale',
    color: '#b86b35',
  },
  {
    id: 'ofalhaefing',
    name: 'Ofalhæfing',
    shortDescription:
      'Að draga almenna reglu af einu erfiðu atviki („alltaf“, „aldrei“, „allir“).',
    example: '„Þetta gerist alltaf hjá mér; ég næ aldrei tökum á neinu.“',
    icon: 'infinity',
    color: '#7b5ea7',
  },
  {
    id: 'neikvaed-sia',
    name: 'Neikvæð sía',
    shortDescription:
      'Að einblína eingöngu á eitt neikvætt smáatriði og líta fram hjá öllu því góða í heildarmyndinni.',
    example: '„Ég fékk hrós fyrir kynninguna en hikstaði einu sinni — þetta gekk ömurlega.“',
    icon: 'filter',
    color: '#5a6e7f',
  },
  {
    id: 'tilfinningarok',
    name: 'Tilfinningarök',
    shortDescription:
      'Að álykta að af því manni líði illa eða sé kvíðinn hljóti eitthvað slæmt að vera satt.',
    example: '„Mér líður eins og ég sé byrði, þess vegna hlýt ég að vera það.“',
    icon: 'heart-pulse',
    color: '#c25263',
  },
  {
    id: 'allt-eda-ekkert',
    name: 'Allt-eða-ekkert hugsun',
    shortDescription:
      'Að sjá hluti eingöngu sem fullkomna eða algerlega misheppnaða án nokkurs millivegar.',
    example: '„Ef þetta gengur ekki 100% upp hjá mér, þá er ég algerlega misheppnaður.“',
    icon: 'contrast',
    color: '#4e735f',
  },
  {
    id: 'gera-litid-ur-jakvaedu',
    name: 'Að gera lítið úr því jákvæða',
    shortDescription:
      'Að afskrifa góða hluti eða eigin árangur sem heppni, tilviljun eða eitthvað sem „telst ekki með“.',
    example: '„Þetta tókst bara af því verkefnið var létt, ekki af því ég stóð mig vel.“',
    icon: 'trending-down',
    color: '#3f7d76',
  },
  {
    id: 'spadomar',
    name: 'Spádómar',
    shortDescription:
      'Að spá fyrir um að framtíðin fari illa eins og það sé þegar orðin staðreynd.',
    example: '„Ég á ekki eftir að geta sofnað í nótt og morgundagurinn verður ónýtur.“',
    icon: 'telescope',
    color: '#4f6eb3',
  },
  {
    id: 'hugsanalesning',
    name: 'Hugsanalesning',
    shortDescription:
      'Að telja sig vita hvað aðrir eru að hugsa (oftast neikvætt um mann) án raunverulegra sannana.',
    example: '„Hún svaraði stutt — hún er örugglega pirruð út í mig.“',
    icon: 'message-question',
    color: '#8d5b8f',
  },
  {
    id: 'aetti-reglur',
    name: '„Ætti / verður“-reglur',
    shortDescription:
      'Að setja sér eða öðrum strangar, ósveigjanlegar kröfur sem kalla fram sektarkennd, skömm eða gremju.',
    example: '„Ég ætti alltaf að geta haldið öllu í fullkomnu lagi án þess að þreytast.“',
    icon: 'gavel',
    color: '#a9752b',
  },
  {
    id: 'stimplanir',
    name: 'Stimplanir',
    shortDescription:
      'Að skilgreina sjálfan sig eða aðra með einu hörðu orði út frá mistökum.',
    example: '„Ég gleymdi þessu — ég er algjör auli.“',
    icon: 'tag',
    color: '#b54f45',
  },
];

/**
 * Retired distortions kept for resolving older thought records, backups, and
 * legacy imports without displaying them in the active checklist.
 */
export const LEGACY_COGNITIVE_DISTORTIONS: CognitiveDistortion[] = [
  {
    id: 'hamfarahugsun',
    name: 'Hamfarahugsun',
    shortDescription:
      'Að búast sjálfkrafa við verstu hugsanlegu útkomu og ofmeta hversu alvarleg hún yrði.',
    example: '„Ef ég geri mistök á fundinum missi ég örugglega vinnuna og allt hrynur.“',
    icon: 'flame',
    color: '#c4573a',
  },
  {
    id: 'personugerving',
    name: 'Persónugerving',
    shortDescription:
      'Að taka á sig sökina fyrir hluti sem maður stjórnar ekki eða tengja viðbrögð annarra sjálfkrafa við sjálfan sig.',
    example: '„Andrúmsloftið var þungt við matarborðið — það hlýtur að vera mér að kenna.“',
    icon: 'crosshair',
    color: '#6d6a9c',
  },
  {
    id: 'ykjun-og-smaettun',
    name: 'Ýkjun og smættun',
    shortDescription:
      'Að gera mistök og erfiðleika mun stærri en þeir eru og draga um leið úr eigin styrkleikum.',
    example:
      '„Þessi litlu mistök eyðilögðu allt, en það sem ég gerði vel skiptir engu máli.“',
    icon: 'maximize',
    color: '#9c6449',
  },
];

const DISTORTION_MAP = new Map<string, CognitiveDistortion>(
  [...COGNITIVE_DISTORTIONS, ...LEGACY_COGNITIVE_DISTORTIONS].map((d) => [d.id, d]),
);

export function getDistortionById(id: string): CognitiveDistortion | undefined {
  return DISTORTION_MAP.get(id);
}
