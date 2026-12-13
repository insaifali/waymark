import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { badRequest } from '../lib/errors';

/** Validates req.body with a Zod schema on the SERVER. Unknown fields are stripped. */
export function validateBody<S extends z.ZodType>(schema: S): RequestHandler {
  return (req, _res, next) => {
    const r = schema.safeParse(req.body);
    if (!r.success) {
      const fields = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      const err = badRequest();
      (err as unknown as { fields: unknown }).fields = fields;
      return next(err);
    }
    req.body = r.data;
    next();
  };
}
