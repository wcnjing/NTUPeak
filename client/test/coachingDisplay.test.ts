import { describe, expect, it } from 'vitest';
import { createCoachingDisplay } from '../src/scan/coachingDisplay';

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
