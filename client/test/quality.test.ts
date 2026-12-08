import { describe, expect, it } from 'vitest';
import { measureQuality } from '../src/scan/quality';
import { coachingFor, firstFailingCheck } from '../src/scan/coaching';
import { boxBlur, makeImageData } from './helpers';

const W = 200, H = 150;
const guide = { x: 20, y: 15, w: 160, h: 120 };
const inGuide = (x: number, y: number) => x >= guide.x && x < guide.x + guide.w && y >= guide.y && y < guide.y + guide.h;

/** Card exactly filling the guide: checker texture (sharp), plain background outside. */
function card(bg: number, lo: number, hi: number, patch = false) {
  return makeImageData(W, H, (x, y) => {
    if (!inGuide(x, y)) return [bg, bg, bg];
    if (patch && x < guide.x + 51 && y < guide.y + 24) return [255, 255, 255]; // ~10% of the guide
    const v = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? hi : lo;
    return [v, v, v];
  });
}

describe('measureQuality / coaching', () => {
  it('dark image → tooDark', () => {
    const m = measureQuality(card(5, 10, 40), guide);
    expect(m.cardInFrame).toBe(true);
    expect(m.luminance).toBeLessThan(70);
    expect(coachingFor(m)).toBe('coach.tooDark');
  });

  it('blown-out patch inside guide → glare', () => {
    const m = measureQuality(card(100, 50, 200, true), guide);
    expect(m.glareRatio).toBeGreaterThan(0.03);
    expect(coachingFor(m)).toBe('coach.glare');
  });

  it('uniform grey (no edges) → notInFrame', () => {
    const m = measureQuality(makeImageData(W, H, () => [120, 120, 120]), guide);
    expect(m.cardInFrame).toBe(false);
    expect(coachingFor(m)).toBe('coach.notInFrame');
  });

  it('box-blurred card → blur', () => {
    const m = measureQuality(boxBlur(card(100, 50, 200), 4), guide);
    expect(m.cardInFrame).toBe(true);
    expect(m.blurVariance).toBeLessThan(120);
    expect(coachingFor(m)).toBe('coach.blur');
  });

  it('sharp high-contrast card → null', () => {
    const m = measureQuality(card(100, 50, 200), guide);
    expect(m.blurVariance).toBeGreaterThanOrEqual(120);
    expect(coachingFor(m)).toBeNull();
  });

  it('priority: dark and blurry reports tooDark', () => {
    const m = measureQuality(boxBlur(card(5, 10, 90), 3), guide);
    expect(m.blurVariance).toBeLessThan(120);
    expect(coachingFor(m)).toBe('coach.tooDark');
    expect(firstFailingCheck({ luminance: 30, glareRatio: 0.5, blurVariance: 1, cardInFrame: true })).toBe('TOO_DARK');
    expect(firstFailingCheck({ luminance: 250, glareRatio: 0.5, blurVariance: 1, cardInFrame: true })).toBe('TOO_BRIGHT');
  });

  it('downscales large frames but still measures correctly', () => {
    const big = makeImageData(1280, 960, (x, y) => {
      const inG = x >= 128 && x < 1152 && y >= 96 && y < 864;
      if (!inG) return [100, 100, 100];
      const v = (Math.floor(x / 32) + Math.floor(y / 32)) % 2 ? 200 : 50;
      return [v, v, v];
    });
    const m = measureQuality(big, { x: 128, y: 96, w: 1024, h: 768 });
    expect(m.cardInFrame).toBe(true);
    expect(m.luminance).toBeGreaterThan(110);
    expect(m.luminance).toBeLessThan(140);
  });
});
