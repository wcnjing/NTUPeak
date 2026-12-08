// Customer routes: OTP, application journey, status lookup, scanner settings and scan-session reports.
import { timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { OCCUPATIONS, PURPOSES } from '@ntupeak/shared';
import { HttpError, NotFoundError, ValidationError } from '../errors.js';
import * as service from '../applications/service.js';
import * as repo from '../applications/repo.js';
import { getScannerSettings, parseSessionReport, recordScanSession } from '../scanner/sessions.js';
import { deviceClassFrom } from '../scanner/deviceClass.js';
import type { ocrDocumentSide } from '../ocr/ocrSide.js';

export interface ApplyRouteOptions {
  ocr: typeof ocrDocumentSide;
  today?: () => Date;
}

export const DEV_OTP = '123456';
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

// ---- validation ----

const phone = z.string().regex(/^\+?855\d{8,9}$/, 'phone must be a Cambodian number (+855…)');
const side = z.enum(['front', 'back', 'page']);
const schemas = {
  otpRequest: z.object({ phone }),
  create: z.object({ phone, otp: z.string() }),
  documentType: z.strictObject({ documentType: z.enum(['ID_CARD', 'PASSPORT']) }),
  quality: z.strictObject({
    luminance: z.number().min(0), glareRatio: z.number().min(0), blurVariance: z.number().min(0), cardInFrame: z.boolean(),
  }),
  details: z.strictObject({
    address: z.string().trim().min(1).max(200),
    occupation: z.enum(OCCUPATIONS),
    purpose: z.enum(PURPOSES),
  }),
  event: z.strictObject({ type: z.literal('STEP_ENTERED'), step: z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/) }),
};

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  throw new ValidationError(`invalid request: ${where}${issue.message}`);
}

// ---- uploads ----

/** Detects the real image type from magic bytes; null when the bytes are not a JPEG, PNG or WebP. */
export function sniffImageMime(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.includes(file.mimetype)) cb(null, true);
    else cb(new HttpError(415, 'image must be JPEG, PNG or WebP'));
  },
}).single('image');

function uploadedImage(file: Express.Multer.File | undefined): { bytes: Uint8Array; mime: string } {
  if (!file) throw new ValidationError('invalid request: image is required');
  const mime = sniffImageMime(file.buffer);
  if (!mime) throw new HttpError(415, 'image must be JPEG, PNG or WebP');
  return { bytes: new Uint8Array(file.buffer), mime };
}

// ---- auth ----

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Unknown application → 404; missing or wrong `X-App-Token` → 401. */
const appToken = (db: DatabaseSync): RequestHandler => (req, _res, next) => {
  const expected = repo.getToken(db, String(req.params.id));
  if (expected === undefined) throw new NotFoundError('application not found');
  const given = req.get('X-App-Token');
  if (!given || !sameToken(given, expected)) throw new HttpError(401, 'invalid application token');
  next();
};

// ---- routes ----

export function applyRouter(db: DatabaseSync, opts: ApplyRouteOptions): Router {
  const r = Router();
  const today = opts.today ?? (() => new Date());
  const deps = (): service.ServiceDeps => ({ ocr: opts.ocr, today: today() });
  const auth = appToken(db);
  const id = (p: { id?: string | string[] }) => String(p.id);

  r.post('/otp/request', (req, res) => {
    parse(schemas.otpRequest, req.body);
    res.json({ devCode: DEV_OTP });
  });

  r.post('/applications', (req, res) => {
    const body = parse(schemas.create, req.body);
    if (body.otp !== DEV_OTP) throw new ValidationError('invalid one-time code');
    res.status(201).json(service.createApplication(db, body.phone));
  });

  r.post('/applications/:id/consent', auth, (req, res) => {
    service.giveConsent(db, id(req.params));
    res.status(204).end();
  });

  r.post('/applications/:id/document-type', auth, (req, res) => {
    const { documentType } = parse(schemas.documentType, req.body);
    service.chooseDocumentType(db, id(req.params), documentType);
    res.status(204).end();
  });

  r.post('/applications/:id/scans', auth, upload, async (req, res) => {
    const s = parse(side, req.body?.side);
    let rawQuality: unknown;
    try {
      rawQuality = JSON.parse(String(req.body?.quality));
    } catch {
      throw new ValidationError('invalid request: quality must be JSON');
    }
    const quality = parse(schemas.quality, rawQuality);
    const image = uploadedImage(req.file);
    res.json(await service.recordScan(db, deps(), id(req.params), s, image, quality));
  });

  r.post('/applications/:id/scans/:side/confirm', auth, (req, res) => {
    service.confirmSide(db, id(req.params), parse(side, req.params.side));
    res.status(204).end();
  });

  r.post('/applications/:id/selfie', auth, upload, (req, res) => {
    service.saveSelfie(db, id(req.params), uploadedImage(req.file));
    res.status(204).end();
  });

  r.put('/applications/:id/details', auth, (req, res) => {
    service.saveDetails(db, id(req.params), parse(schemas.details, req.body));
    res.status(204).end();
  });

  r.post('/applications/:id/events', auth, (req, res) => {
    const { step } = parse(schemas.event, req.body);
    service.recordStepEntered(db, id(req.params), step);
    res.status(204).end();
  });

  r.post('/applications/:id/submit', auth, async (req, res) => {
    const { status, decision } = await service.submit(db, deps(), id(req.params));
    res.json({ status, customerMessageKey: service.customerMessageKey(status, decision) });
  });

  r.get('/status/:reference', (req, res) => {
    res.json(service.statusByReference(db, String(req.params.reference)));
  });

  r.get('/applications/:id/scanner-settings', auth, (_req, res) => {
    res.json(getScannerSettings(db));
  });

  r.post('/applications/:id/scan-sessions', auth, (req, res) => {
    const report = parseSessionReport(req.body);
    res.status(201).json(recordScanSession(db, id(req.params), report, deviceClassFrom(req.get('User-Agent'))));
  });

  return r;
}
