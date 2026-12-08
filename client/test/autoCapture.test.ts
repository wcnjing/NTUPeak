import { describe, expect, it } from 'vitest';
import { createAutoCapture } from '../src/scan/autoCapture';

describe('autoCapture', () => {
  it('captures after 1000ms continuous pass', () => {
    const a = createAutoCapture();
    expect(a.update(true, 0)).toBe('WAIT');
    expect(a.update(true, 999)).toBe('WAIT');
    expect(a.update(true, 1000)).toBe('CAPTURE');
  });
  it('a failing frame restarts the hold', () => {
    const a = createAutoCapture();
    a.update(true, 0);
    a.update(false, 600);
    expect(a.update(true, 700)).toBe('WAIT');
    expect(a.update(true, 1500)).toBe('WAIT');
    expect(a.update(true, 1700)).toBe('CAPTURE');
  });
  it('captures only once until reset', () => {
    const a = createAutoCapture();
    a.update(true, 0);
    expect(a.update(true, 1000)).toBe('CAPTURE');
    expect(a.update(true, 2000)).toBe('WAIT');
    a.reset();
    a.update(true, 3000);
    expect(a.update(true, 4000)).toBe('CAPTURE');
  });
});
