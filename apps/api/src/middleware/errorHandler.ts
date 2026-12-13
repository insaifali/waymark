import { channel } from 'node:diagnostics_channel';
import { Prisma } from '@waymark/db';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError, notFound, conflict } from '../lib/errors';
import { logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Not found.' });
};

/** Users get a short safe message; details stay in the server log. Fail closed. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') err = notFound();
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') err = conflict();
  if (err instanceof HttpError) {
    const fields = (err as unknown as { fields?: unknown }).fields;
    res
      .status(err.status)
      .json({ error: err.publicMessage, code: err.code, ...(fields ? { fields } : {}) });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ error: 'That request is too large.' });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  const event = { method: req.method, status: 500, at: new Date().toISOString() };
  channel('waymark.api.error').publish(event);
  logger.error(event, 'Unhandled request error');
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
};
