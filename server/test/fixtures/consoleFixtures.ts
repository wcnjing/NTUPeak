// Shared setup for console and demo API tests: in-memory db, seeded staff, and helpers that drive
// a customer application through the public API to a chosen outcome.
import { expect } from 'vitest';
import request from 'supertest';
import type { DatabaseSync } from 'node:sqlite';
import type { Express } from 'express';
import type { FieldMap, QualityMetrics, ReadField, ScanSessionReport, Side } from '@ntupeak/shared';
import { openDb, migrate } from '../../src/db.js';
import { seedStaff } from '../../src/staff.js';
import { createApp } from '../../src/app.js';
import type { AppOptions } from '../../src/app.js';
import type { FaceBand } from '../../src/faceMatch.js';
import type { ocrDocumentSide } from '../../src/ocr/ocrSide.js';

const mrz = (value: string, checkDigitValid: boolean | null = true): ReadField =>
  ({ value, confidence: 0.95, checkDigitValid, source: 'MRZ' });
const viz = (value: string): ReadField => ({ value, confidence: 0.95, checkDigitValid: null, source: 'VIZ' });

export const goodFront = (): FieldMap => ({ printedName: viz('SOK DARA'), printedDateOfBirth: viz('1990-01-01') });
export const goodBack = (documentNumber = 'UT1000001'): FieldMap => ({
  fullName: mrz('SOK DARA', null), dateOfBirth: mrz('1990-01-01'), documentNumber: mrz(documentNumber),
  expiryDate: mrz('2030-01-01'), sex: mrz('M', null), nationality: mrz('KHM', null),
});

const quality: QualityMetrics = { luminance: 0.5, glareRatio: 0.01, blurVariance: 250, cardInFrame: true };
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
export const TODAY = new Date('2026-12-08T00:00:00Z');

export const report = (over: Partial<ScanSessionReport> = {}): ScanSessionReport => ({
  side: 'front', action: 'SUCCESS', captureMode: 'AUTO', durationMs: 4200, detectedAfterMs: 800, framesAnalysed: 60,
  checkFailCounts: { NOT_IN_FRAME: 10, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 3, BLUR: 2 }, timeoutReason: null,
  sessionNo: 1, cameraResolution: '1920x1080', forcedFault: null, configVersion: 1, ...over,
});

export interface Created { id: string; reference: string; token: string }

export interface Harness {
  db: DatabaseSync;
  app: Express;
  /** Rebuilds the app on the same db with other options. */
  remake(opts?: Partial<AppOptions>): void;
  /** A DRAFT application with consent and document type ID_CARD. */
  draft(): Promise<Created>;
  /** A submitted application; band picks the mock face score: good → APPROVED, low → IN_REVIEW, veryLow → REJECTED. */
  submitted(band: FaceBand, opts?: { documentNumber?: string; withSession?: boolean }): Promise<Created>;
}

export function harness(): Harness {
  const db = openDb(':memory:');
  migrate(db);
  seedStaff(db);
  let documentNumber = 'UT1000001';
  let seq = 2000001;
  const ocr: typeof ocrDocumentSide = async (_image, _type, side: Side) =>
    ({ fields: side === 'front' ? goodFront() : goodBack(documentNumber), rawText: 'RAW' });

  const h: Harness = {
    db,
    app: createApp(db, { ocr, today: () => TODAY, demo: true }),
    remake(opts = {}) {
      h.app = createApp(db, { ocr, today: () => TODAY, demo: true, ...opts });
    },
    async draft() {
      const res = await request(h.app).post('/api/applications').send({ phone: '+85512345678', otp: '123456' });
      expect(res.status).toBe(201);
      const a = res.body as Created;
      expect((await post(h.app, a, '/consent').send({})).status).toBe(204);
      expect((await post(h.app, a, '/document-type').send({ documentType: 'ID_CARD' })).status).toBe(204);
      return a;
    },
    async submitted(band, opts = {}) {
      documentNumber = opts.documentNumber ?? `UT${seq++}`;
      const a = await h.draft();
      if (opts.withSession) {
        expect((await post(h.app, a, '/scan-sessions').send(report({ side: 'front' }))).status).toBe(201);
      }
      for (const side of ['front', 'back'] as const) {
        const scan = await post(h.app, a, '/scans')
          .field('side', side).field('quality', JSON.stringify(quality))
          .attach('image', JPEG, { filename: 'card.jpg', contentType: 'image/jpeg' });
        expect(scan.status).toBe(200);
        expect((await post(h.app, a, `/scans/${side}/confirm`)).status).toBe(204);
      }
      expect((await post(h.app, a, '/selfie').attach('image', JPEG, { filename: 'me.jpg', contentType: 'image/jpeg' })).status).toBe(204);
      const details = await request(h.app).put(`/api/applications/${a.id}/details`).set('X-App-Token', a.token)
        .send({ address: '12 Street 271, Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' });
      expect(details.status).toBe(204);
      db.prepare("INSERT OR REPLACE INTO demo_state (key, value) VALUES ('faceBand', ?)").run(band);
      const sub = await post(h.app, a, '/submit');
      expect(sub.status).toBe(200);
      return a;
    },
  };
  return h;
}

const post = (app: Express, a: Created, path: string) =>
  request(app).post(`/api/applications/${a.id}${path}`).set('X-App-Token', a.token);

export const REVIEWER = 'rev1';
export const ADMIN = 'adm1';
