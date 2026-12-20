import { describe, expect, it } from 'vitest';
import { ads, AD_LIMITS, pickAds } from '../data/ads';

describe('Sponsored Links ads', () => {
  it('keep the old AdWords length limits and unique ids', () => {
    for (const a of ads) {
      expect(a.title.length, a.id).toBeLessThanOrEqual(AD_LIMITS.title);
      expect(a.line1.length, a.id).toBeLessThanOrEqual(AD_LIMITS.line);
      expect(a.line2.length, a.id).toBeLessThanOrEqual(AD_LIMITS.line);
      expect(a.displayUrl.length, a.id).toBeLessThanOrEqual(AD_LIMITS.url);
      expect(a.keywords.every((k) => k === k.toLowerCase()), a.id).toBe(true);
    }
    expect(new Set(ads.map((a) => a.id)).size).toBe(ads.length);
  });

  it('rotates through every ad without repeats', () => {
    const seen = new Set<string>();
    for (let o = 0; o < ads.length; o += 4) {
      const shown = pickAds('', o, 4);
      expect(new Set(shown.map((a) => a.id)).size).toBe(shown.length);
      shown.forEach((a) => seen.add(a.id));
    }
    expect(seen.size).toBe(ads.length);
  });

  it('puts ads matching the search first', () => {
    expect(pickAds('linux', 0, 4)[0].id).toBe('shellwood');
    expect(pickAds('scorm module', 3, 4)[0].id).toBe('scorm-studio');
    expect(pickAds('zzzz', 0, 4)).toHaveLength(4);
  });

  it('never names Coolby by anything but the handle', () => {
    const text = JSON.stringify(ads).toLowerCase();
    expect(text).not.toMatch(/\bdean\b/);
  });
});
