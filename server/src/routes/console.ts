// Reviewer console routes. Every route except GET /staff needs `X-Staff-Id` of a seeded staff user;
// admin-only routes answer 403 to reviewers.
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import { ALL_RULE_IDS, APPROVE_REASONS, REJECT_REASONS } from '@ntupeak/shared';
import type { AppStatus, RuleId, ScannerConfig, Staff } from '@ntupeak/shared';
import { appendEvent, listEvents, verifyChain } from '../audit.js';
import { HttpError, NotFoundError, ValidationError } from '../errors.js';
import { getStaff, listStaff } from '../staff.js';
import { listWatchlist } from '../watchlist.js';
import * as service from '../applications/service.js';
import * as repo from '../applications/repo.js';
import { getApplicationDetail, listQueueItems } from '../applications/views.js';
import { getActiveConfig, saveConfig, validateConfig } from '../rules/configStore.js';
import { getScannerConfig, listScannerConfigs, saveScannerConfig } from '../scanner/configStore.js';
import { getDiagnostics } from '../scanner/diagnostics.js';
import { REJECTED_IMAGE_RETENTION_DAYS, purgeRejected } from '../purge.js';

const STATUSES: AppStatus[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'IN_REVIEW', 'REJECTED'];
const NOTE_MAX = 500;

const unit = z.number().min(0).max(1);
const schemas = {
  status: z.enum(STATUSES as [AppStatus, ...AppStatus[]]).optional(),
  rule: z.enum(ALL_RULE_IDS as [RuleId, ...RuleId[]]).optional(),
  decision: z.discriminatedUnion('outcome', [
    z.strictObject({ outcome: z.literal('APPROVE'), reasonCode: z.enum(APPROVE_REASONS), note: z.string().optional() }),
    z.strictObject({ outcome: z.literal('REJECT'), reasonCode: z.enum(REJECT_REASONS), note: z.string().optional() }),
  ]),
  rules: z.strictObject({
    version: z.number().optional(), // ignored: the server assigns the next version
    enabled: z.record(z.enum(ALL_RULE_IDS as [RuleId, ...RuleId[]]), z.boolean()),
    minAge: z.number().int().min(16).max(25),
    ocrConfidenceThreshold: unit,
    nameSimilarityThreshold: unit,
    faceReviewBelow: unit,
    faceRejectBelow: unit,
    watchlistSimilarityThreshold: unit,
  }),
  isoDate: z.iso.datetime({ offset: true }).optional(),
};

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  throw new ValidationError(`invalid request: ${where}${issue.message}`);
}

const query = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);

const staffOf = (res: Response): Staff => res.locals.staff as Staff;

/** Unknown or missing `X-Staff-Id` → 401. */
const requireStaff = (db: DatabaseSync): RequestHandler => (req, res, next) => {
  const id = req.get('X-Staff-Id');
  const staff = id ? getStaff(db, id) : undefined;
  if (!staff) throw new HttpError(401, 'staff sign-in required');
  res.locals.staff = staff;
  next();
};

const requireAdmin: RequestHandler = (_req, res, next) => {
  if (staffOf(res).role !== 'ADMIN') throw new HttpError(403, 'admin only');
  next();
};

/** Reason note: required (1–500 chars after trim) for OTHER, optional otherwise; empty means none. */
function decisionNote(reasonCode: string, note: string | undefined): string | null {
  const trimmed = note?.trim() ?? '';
  if (trimmed.length > NOTE_MAX) throw new ValidationError(`invalid request: note must be at most ${NOTE_MAX} characters`);
  if (reasonCode === 'OTHER' && trimmed.length === 0) throw new ValidationError('invalid request: note is required for OTHER');
  return trimmed.length > 0 ? trimmed : null;
}

export function consoleRouter(db: DatabaseSync): Router {
  const r = Router();
  const id = (p: { id?: string | string[] }) => String(p.id);
  const actor = (res: Response) => staffOf(res).id;

  r.get('/staff', (_req, res) => {
    res.json(listStaff(db));
  });

  r.use(requireStaff(db));

  r.get('/queue', (req, res) => {
    const rule = parse(schemas.rule, query(req.query.rule));
    res.json(listQueueItems(db, { status: 'IN_REVIEW', rule }));
  });

  r.get('/applications', (req, res) => {
    const status = parse(schemas.status, query(req.query.status));
    res.json(listQueueItems(db, { status }));
  });

  r.get('/applications/:id', (req, res) => {
    const detail = getApplicationDetail(db, id(req.params));
    appendEvent(db, { actor: `staff:${actor(res)}`, applicationId: detail.id, type: 'APPLICATION_VIEWED', payload: {} });
    res.json(detail);
  });

  r.get('/applications/:id/audit', (req, res) => {
    const appId = id(req.params);
    if (!repo.getApplication(db, appId)) throw new NotFoundError('application not found');
    res.json(listEvents(db, appId));
  });

  r.post('/applications/:id/decision', (req, res) => {
    const body = parse(schemas.decision, req.body);
    const note = decisionNote(body.reasonCode, body.note);
    service.decide(db, id(req.params), actor(res), { outcome: body.outcome, reasonCode: body.reasonCode, note });
    res.status(204).end();
  });

  r.get('/images/:id', (req, res) => {
    const img = repo.getImage(db, id(req.params));
    if (!img) throw new NotFoundError('image not found');
    res.set('Cache-Control', 'no-store').type(img.mime).send(Buffer.from(img.bytes));
  });

  r.get('/rules', (_req, res) => {
    res.json(getActiveConfig(db));
  });

  r.put('/rules', requireAdmin, (req, res) => {
    const { version: _ignored, ...next } = parse(schemas.rules, req.body);
    const config = next as Parameters<typeof saveConfig>[1];
    try {
      validateConfig(config); // cross-field checks (e.g. faceRejectBelow <= faceReviewBelow, every rule present)
    } catch (err) {
      throw new ValidationError(`invalid request: ${(err as Error).message}`);
    }
    res.json(saveConfig(db, config, actor(res)));
  });

  r.get('/watchlist', (_req, res) => {
    res.json(listWatchlist(db));
  });

  r.get('/audit/verify', (_req, res) => {
    res.json(verifyChain(db));
  });

  r.get('/funnel', (_req, res) => {
    const rows = db.prepare(
      `SELECT json_extract(payload, '$.step') AS step, COUNT(DISTINCT application_id) AS entered
       FROM audit_events WHERE type = 'STEP_ENTERED' GROUP BY step ORDER BY entered DESC, MIN(id)`,
    ).all() as unknown as { step: string; entered: number }[];
    res.json(rows.map((x) => ({ step: x.step, entered: x.entered })));
  });

  r.get('/scanner-config', (_req, res) => {
    res.json(getScannerConfig(db));
  });

  r.get('/scanner-configs', (_req, res) => {
    res.json(listScannerConfigs(db));
  });

  r.put('/scanner-config', requireAdmin, (req, res) => {
    const { version: _ignored, ...next } = (req.body ?? {}) as Partial<ScannerConfig>;
    res.json(saveScannerConfig(db, next as Omit<ScannerConfig, 'version'>, actor(res)));
  });

  r.get('/diagnostics', (req, res) => {
    const fromIso = parse(schemas.isoDate, query(req.query.from));
    const toIso = parse(schemas.isoDate, query(req.query.to));
    res.json(getDiagnostics(db, { includeForced: req.query.includeForced === 'true', fromIso, toIso }));
  });

  r.get('/retention', (_req, res) => {
    res.json({ rejectedImageRetentionDays: REJECTED_IMAGE_RETENTION_DAYS });
  });

  r.post('/purge', requireAdmin, (_req, res) => {
    res.json(purgeRejected(db, actor(res)));
  });

  return r;
}
