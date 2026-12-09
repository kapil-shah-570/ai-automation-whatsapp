import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

interface Schemas { body?: ZodType; query?: ZodType; params?: ZodType }

/** Validates and replaces req.body; parsed query goes to req.vquery (Express 5 query is read-only). */
export const validate =
  (s: Schemas): RequestHandler =>
  (req, _res, next) => {
    try {
      if (s.params) Object.assign(req.params, s.params.parse(req.params));
      if (s.query) req.vquery = s.query.parse(req.query);
      if (s.body) req.body = s.body.parse(req.body ?? {});
      next();
    } catch (err) {
      next(err);
    }
  };
