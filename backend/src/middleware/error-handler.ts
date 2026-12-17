import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { MulterError } from 'multer';
import { AppError } from '../common/errors';
import { logger } from '../common/logger';
import { isProd } from '../config/env';
import { WhatsAppApiError } from '../modules/whatsapp/whatsapp.client';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details: unknown;

  if (err instanceof AppError) {
    ({ statusCode: status, code, message, details } = err);
  } else if (err instanceof WhatsAppApiError) {
    // Meta rejected the request: show its message instead of a generic 500.
    status = err.authError ? 400 : err.status >= 500 || err.status === 429 ? 502 : 400;
    code = err.authError ? 'WHATSAPP_AUTH_ERROR' : 'WHATSAPP_ERROR';
    message = err.authError ? 'WhatsApp rejected the access token. Update it on the Connections page.' : `WhatsApp: ${err.message}`;
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    code = 'INVALID_ID';
    message = `Invalid value for ${err.path}`;
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Data validation failed';
    details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
  } else if (err?.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'A record with the same unique value already exists';
    details = err.keyValue ? Object.keys(err.keyValue) : undefined;
  } else if (err instanceof MulterError) {
    status = 400;
    code = 'UPLOAD_ERROR';
    message = err.message;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON body';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body too large';
  }

  if (status >= 500) logger.error({ err, requestId: req.requestId, path: req.path }, 'Unhandled error');
  res.status(status).json({
    success: false,
    error: { code, message, ...(details ? { details } : {}), ...(status >= 500 && !isProd ? { debug: String(err?.message ?? err) } : {}) },
    requestId: req.requestId,
  });
};
