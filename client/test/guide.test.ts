import { describe, expect, it } from 'vitest';
import { GUIDE_RATIO, guideInFrame } from '../src/scan/guide';

describe('guideInFrame', () => {
  it('centres an ID-1 box at 80% width without layout', () => {
    const g = guideInFrame(640, 480, GUIDE_RATIO.front, null);
    expect(g.w).toBeCloseTo(512);
    expect(g.h).toBeCloseTo(512 / (85.6 / 54));
    expect(g.x).toBeCloseTo(64);
    expect(g.y).toBeCloseTo((480 - g.h) / 2);
  });

  it('limits by height in a wide frame', () => {
    const g = guideInFrame(640, 200, GUIDE_RATIO.page, null);
    expect(g.h).toBeCloseTo(160);
    expect(g.w).toBeCloseTo(160 * (125 / 88));
  });

  it('maps the on-screen frame back through object-fit: cover', () => {
    // 640×360 frame shown in a 360×640 portrait view: scale 640/360, cropped left/right.
    const scale = 640 / 360;
    const offX = (360 - 640 * scale) / 2;
    const g = guideInFrame(640, 360, GUIDE_RATIO.front, { view: { w: 360, h: 640 }, box: { x: 20, y: 220, w: 320, h: 200 } });
    expect(g.x).toBeCloseTo((20 - offX) / scale);
    expect(g.w).toBeCloseTo(320 / scale);
    expect(g.y).toBeCloseTo(220 / scale);
    expect(g.h).toBeCloseTo(200 / scale);
  });
});
