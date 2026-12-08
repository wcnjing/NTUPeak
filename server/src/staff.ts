// Mock staff users (login is a picker; the console sends `X-Staff-Id`).
import type { DatabaseSync } from 'node:sqlite';
import type { Staff } from '@ntupeak/shared';

export const STAFF: Staff[] = [
  { id: 'rev1', name: 'Dara Reviewer', role: 'REVIEWER' },
  { id: 'rev2', name: 'Sophea Reviewer', role: 'REVIEWER' },
  { id: 'adm1', name: 'Admin User', role: 'ADMIN' },
];

/** Inserts the mock staff when the table is empty. */
export function seedStaff(db: DatabaseSync): void {
  const n = (db.prepare('SELECT COUNT(*) AS n FROM staff').get() as { n: number }).n;
  if (n > 0) return;
  const ins = db.prepare('INSERT INTO staff (id, name, role) VALUES (?,?,?)');
  for (const s of STAFF) ins.run(s.id, s.name, s.role);
}

export function listStaff(db: DatabaseSync): Staff[] {
  return db.prepare('SELECT id, name, role FROM staff ORDER BY role DESC, id').all() as unknown as Staff[];
}

export function getStaff(db: DatabaseSync, id: string): Staff | undefined {
  return db.prepare('SELECT id, name, role FROM staff WHERE id = ?').get(id) as Staff | undefined;
}
