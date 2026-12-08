// Express app factory. No listener here: main.ts listens, tests drive the app with supertest.
import type { DatabaseSync } from 'node:sqlite';
import express from 'express';
import type { ErrorRequestHandler, Express } from 'express';
import multer from 'multer';
import { ConflictError, HttpError, NotFoundError, ValidationError } from './errors.js';
import { applyRouter } from './routes/apply.js';
import type { ocrDocumentSide } from './ocr/ocrSide.js';

export interface AppOptions {
  ocr: typeof ocrDocumentSide;
  today?: () => Date;
}

/** Maps errors to `{error, missing?}` JSON. Never sends stack traces or internal messages for 5xx. */
const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const send = (status: number, body: { error: string; missing?: string[] }) => res.status(status).json(body);

  if (err instanceof ValidationError) return send(400, { error: err.message });
  if (err instanceof NotFoundError) return send(404, { error: err.message });
  if (err instanceof ConflictError) {
    return send(409, err.missing ? { error: err.message, missing: err.missing } : { error: err.message });
  }
  if (err instanceof HttpError) return send(err.status, { error: err.message });
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return send(413, { error: 'image larger than 8 MB' });
    return send(400, { error: `invalid upload: ${err.message}` });
  }
  // body-parser errors carry a 4xx status and a type such as 'entity.parse.failed' / 'entity.too.large'.
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status === 413) return send(413, { error: 'request body too large' });
  if (status >= 400 && status < 500) return send(status, { error: 'invalid request body' });

  console.error(err);
  return send(500, { error: 'internal error' });
};

export function createApp(db: DatabaseSync, opts: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '100kb' }));
  app.use('/api', applyRouter(db, opts));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not found' });
  });
  app.use(errorHandler);
  return app;
}
