import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSession, loadSession, saveSession } from '../src/api/session.ts';

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

describe('session', () => {
  it('resumes saved session', () => {
    const s = { id: 'a1', token: 'tok', reference: 'ACC-1', step: 'scanBack' as const };
    saveSession(s);
    expect(loadSession()).toEqual(s);
    clearSession();
    expect(loadSession()).toBeNull();
  });
  it('session survives storage throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(loadSession()).toBeNull();
    expect(() => saveSession({ id: 'a', token: 't', reference: 'r', step: 'welcome' })).not.toThrow();
    expect(() => clearSession()).not.toThrow();
  });
  it('ignores malformed stored data', () => {
    sessionStorage.setItem('ntupeak.session', '{nope');
    expect(loadSession()).toBeNull();
    sessionStorage.setItem('ntupeak.session', JSON.stringify({ id: 1 }));
    expect(loadSession()).toBeNull();
  });
});
