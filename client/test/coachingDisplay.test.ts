import { describe, expect, it } from 'vitest';
import { createCoachingDisplay, createCoachingView } from '../src/scan/coachingDisplay';

describe('coachingDisplay', () => {
  it('ignores a problem shorter than 0.6 s', () => {
    const d = createCoachingDisplay();
    expect(d.update('coach.glare', 0)).toBeNull();
    expect(d.update('coach.glare', 400)).toBeNull();
    expect(d.update(null, 500)).toBeNull();
    expect(d.update('coach.glare', 700)).toBeNull(); // persistence restarts
    expect(d.update('coach.glare', 1200)).toBeNull();
    expect(d.update('coach.glare', 1300)).toBe('coach.glare');
  });

  it('keeps a message at least 1.2 s', () => {
    const d = createCoachingDisplay();
    d.update('coach.tooDark', 0);
    expect(d.update('coach.tooDark', 600)).toBe('coach.tooDark'); // shown from 600
    expect(d.update(null, 800)).toBe('coach.tooDark');
    expect(d.update(null, 1600)).toBe('coach.tooDark'); // passing for 0.8 s, but min show not reached
    expect(d.update(null, 1799)).toBe('coach.tooDark');
    expect(d.update(null, 1800)).toBeNull();
  });

  it('switches to a new persistent problem after min show', () => {
    const d = createCoachingDisplay();
    d.update('coach.glare', 0);
    expect(d.update('coach.glare', 600)).toBe('coach.glare');
    expect(d.update('coach.blur', 700)).toBe('coach.glare');
    expect(d.update('coach.blur', 1300)).toBe('coach.glare'); // persisted, but glare shown < 1.2 s
    expect(d.update('coach.blur', 1800)).toBe('coach.blur');
    expect(d.update('coach.glare', 1900)).toBe('coach.blur'); // a short blip back is ignored
    expect(d.update('coach.blur', 2000)).toBe('coach.blur');
  });

  it('honours custom timings', () => {
    const d = createCoachingDisplay({ showAfterMs: 0, minShowMs: 0 });
    expect(d.update('coach.blur', 0)).toBe('coach.blur');
    expect(d.update(null, 1)).toBeNull();
  });
});

describe('coachingView', () => {
  const run = (keys: (Parameters<ReturnType<typeof createCoachingView>['update']>[0])[], start = 0) => {
    const v = createCoachingView();
    return keys.map((k, i) => v.update(k, start + i * 200));
  };

  it('alternating pass/fail frames never flicker', () => {
    const out = run(Array.from({ length: 30 }, (_, i) => (i % 2 ? null : 'coach.glare')));
    expect(new Set(out.map((o) => o.visual))).toEqual(new Set(['looking']));
    expect(out.every((o) => o.coachKey === null)).toBe(true);
  });

  it('alternating frames keep a shown problem steady', () => {
    const v = createCoachingView();
    for (let t = 0; t <= 800; t += 200) v.update('coach.glare', t); // shown from 600
    const out = Array.from({ length: 20 }, (_, i) => v.update(i % 2 ? 'coach.glare' : null, 1000 + i * 200));
    expect(out.every((o) => o.visual === 'adjust' && o.coachKey === 'coach.glare')).toBe(true);
  });

  it('goes green after two passing frames', () => {
    const out = run([null, null, null]);
    expect(out.map((o) => o.visual)).toEqual(['looking', 'hold', 'hold']);
  });

  it('a pending problem keeps the last stable state, not the default text', () => {
    const v = createCoachingView();
    for (let t = 0; t <= 800; t += 200) v.update('coach.tooDark', t); // tooDark shown from 600
    for (let t = 1000; t <= 2000; t += 200) v.update(null, t); // hold once tooDark has been shown 1.2 s
    expect(v.update(null, 2000).visual).toBe('hold');
    expect(v.update('coach.glare', 2200)).toEqual({ visual: 'hold', coachKey: null }); // blip: stays green
    expect(v.update('coach.glare', 2400)).toEqual({ visual: 'hold', coachKey: null });
    expect(v.update('coach.glare', 2800)).toEqual({ visual: 'adjust', coachKey: 'coach.glare' }); // persisted 0.6 s
  });

  it('a shown problem keeps orange for its minimum show time before green', () => {
    const v = createCoachingView();
    for (let t = 0; t <= 600; t += 200) v.update('coach.blur', t); // shown at 600
    expect(v.update(null, 800).visual).toBe('adjust');
    expect(v.update(null, 1000).visual).toBe('adjust'); // 2 passes, but blur shown only 0.4 s
    expect(v.update(null, 1600).visual).toBe('adjust');
    expect(v.update(null, 1800).visual).toBe('hold'); // 1.2 s reached
  });
});
