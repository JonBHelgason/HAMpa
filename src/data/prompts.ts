export interface GuidingPrompt {
  id: string;
  question: string;
  placeholder: string;
}

export const GUIDING_PROMPTS: GuidingPrompt[] = [
  {
    id: 'efa',
    question: 'Er hægt að draga þessa hugsun í efa? Hvernig?',
    placeholder: 'Staðreyndir með og á móti, eða önnur skýring...',
  },
  {
    id: 'ljos',
    question: 'Hvernig væri hægt að sjá þetta út frá öðru ljósi?',
    placeholder: 'Annað sjónarhorn eða raunsærri hugsun...',
  },
];
