import { describe, expect, it } from 'vitest';
import {
  COGNITIVE_DISTORTIONS,
  LEGACY_COGNITIVE_DISTORTIONS,
  getDistortionById,
} from '../data/distortions';

describe('cognitive distortions catalog', () => {
  it('exposes exactly 10 active cognitive distortions with unique icons and colors', () => {
    expect(COGNITIVE_DISTORTIONS).toHaveLength(10);

    const ids = new Set(COGNITIVE_DISTORTIONS.map((d) => d.id));
    const icons = new Set(COGNITIVE_DISTORTIONS.map((d) => d.icon));
    const colors = new Set(COGNITIVE_DISTORTIONS.map((d) => d.color));

    expect(ids.size).toBe(10);
    expect(icons.size).toBe(10);
    expect(colors.size).toBe(10);

    for (const d of COGNITIVE_DISTORTIONS) {
      expect(d.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(getDistortionById(d.id)).toEqual(d);
    }
  });

  it('keeps retired distortions resolvable via getDistortionById for older records', () => {
    const retiredIds = ['hamfarahugsun', 'personugerving', 'ykjun-og-smaettun'];
    const activeIds = new Set(COGNITIVE_DISTORTIONS.map((d) => d.id));

    expect(LEGACY_COGNITIVE_DISTORTIONS).toHaveLength(3);
    for (const id of retiredIds) {
      expect(activeIds.has(id)).toBe(false);
      const def = getDistortionById(id);
      expect(def).toBeDefined();
      expect(def?.icon).toBeTruthy();
      expect(def?.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
