import { describe, expect, it } from 'vitest';
import { createVoiceCoach } from '../src/scan/voiceCoach.ts';

describe('voice coach', () => {
  it('speaks a line when it first appears and stays quiet while it stays', () => {
    const v = createVoiceCoach();
    expect(v.next('a', 0)).toBe('a');
    expect(v.next('a', 200)).toBeNull();
    expect(v.next('a', 9000)).toBeNull();
  });

  it('speaks each change, but not the same line again within 6 s', () => {
    const v = createVoiceCoach();
    v.next('a', 0);
    expect(v.next('b', 1000)).toBe('b');
    expect(v.next('a', 2000)).toBeNull(); // "a" was said 2 s ago
    expect(v.next('b', 3000)).toBeNull(); // back to b: said 2 s ago
    expect(v.next('a', 7000)).toBe('a');
  });

  it('null is silence and does not count as a change', () => {
    const v = createVoiceCoach();
    v.next('a', 0);
    expect(v.next(null, 100)).toBeNull();
    expect(v.next('a', 200)).toBeNull();
  });

  it('reset lets the current line be said again', () => {
    const v = createVoiceCoach();
    v.next('a', 0);
    v.reset();
    expect(v.next('a', 100)).toBe('a');
  });
});
