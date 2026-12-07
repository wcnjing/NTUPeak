import { DatabaseSync } from 'node:sqlite';

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      token TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      document_type TEXT,
      ocr_unreadable INTEGER NOT NULL DEFAULT 0,
      face_score REAL,
      decision TEXT,
      reviewer_staff_id TEXT,
      reviewer_outcome TEXT,
      reviewer_reason_code TEXT,
      reviewer_note TEXT,
      reviewer_decided_at TEXT,
      phone TEXT,
      address TEXT,
      occupation TEXT,
      purpose TEXT,
      note TEXT,
      consent_at TEXT,
      created_at TEXT NOT NULL,
      submitted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('DOCUMENT','SELFIE')),
      side TEXT,
      mime TEXT NOT NULL,
      bytes BLOB NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scan_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id TEXT NOT NULL,
      side TEXT NOT NULL,
      attempt_no INTEGER NOT NULL,
      image_id TEXT NOT NULL,
      quality TEXT NOT NULL,
      fields TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (application_id, side, attempt_no)
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      actor TEXT NOT NULL,
      application_id TEXT,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_app ON audit_events(application_id);
    CREATE TABLE IF NOT EXISTS rules_configs (
      version INTEGER PRIMARY KEY,
      json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS watchlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      date_of_birth TEXT,
      reason TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('REVIEWER','ADMIN')),
      token TEXT
    );
    CREATE TABLE IF NOT EXISTS demo_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}
