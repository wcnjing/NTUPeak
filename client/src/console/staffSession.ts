import type { Staff } from '@ntupeak/shared';

const KEY = 'ntupeak.staff';

/** Signed-in staff from sessionStorage, or null (also when storage is blocked or the data is malformed). */
export function loadStaff(): Staff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Staff> | null;
    if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || (s.role !== 'REVIEWER' && s.role !== 'ADMIN')) return null;
    return { id: s.id, name: s.name, role: s.role };
  } catch {
    return null;
  }
}

export function saveStaff(s: Staff): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: sign-in lasts until reload */ }
}

export function clearStaff(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
