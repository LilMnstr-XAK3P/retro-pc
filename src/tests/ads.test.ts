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

  it('pins Heilman Tech, CourseCraft and Shellwood at the top, in that order', () => {
    for (const o of [0, 3, 7]) {
      expect(pickAds('', o, 6).slice(0, 3).map((a) => a.id)).toEqual([
        'heilman-tech',
        'coursecraft',
        'shellwood',
      ]);
    }
  });

  it('rotates the other ads without repeats', () => {
    const seen = new Set<string>();
    const pool = ads.filter((a) => !a.pinned);
    for (let o = 0; o < pool.length; o += 3) {
      const shown = pickAds('', o, 6);
      expect(new Set(shown.map((a) => a.id)).size).toBe(shown.length);
      shown.filter((a) => !a.pinned).forEach((a) => seen.add(a.id));
    }
    expect(seen.size).toBe(pool.length);
  });

  it('puts ads matching the search right after the pinned ones', () => {
    expect(pickAds('scorm module', 3, 6)[3].id).toBe('scorm-studio');
    expect(pickAds('platformer', 0, 6)[3].id).toBe('bellis-quest');
    expect(pickAds('zzzz', 0, 6)).toHaveLength(6);
  });

  it('never names Coolby by anything but the handle', () => {
    const text = JSON.stringify(ads).toLowerCase();
    expect(text).not.toMatch(/\bdean\b/);
  });
});
