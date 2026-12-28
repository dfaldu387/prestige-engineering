import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { ApiFailure } from '@abvigor/shared';
import { env } from '../config/env.js';
import { AppError, errors } from '../utils/errors.js';
import { toFieldIssues } from './validate.js';

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get('x-request-id');
  req.requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(errors.notFound(`Route ${req.method} ${req.path}`));
}

/** Maps every failure to the standard error envelope. Stack traces never reach clients. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const send = (status: number, body: ApiFailure['error']) => {
    res.status(status).json({ success: false, error: { ...body, requestId: req.requestId } } satisfies ApiFailure);
  };

  if (err instanceof AppError) {
    send(err.status, { code: err.code, message: err.message, details: err.details });
    return;
  }
  if (err instanceof z.ZodError) {
    send(400, { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: toFieldIssues(err) });
    return;
  }
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    send(tooLarge ? 413 : 400, {
      code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR',
      message: tooLarge ? 'File exceeds the maximum allowed size' : err.message,
    });
    return;
  }
  const httpErr = err as { type?: string; status?: number };
  if (httpErr?.type === 'entity.too.large') {
    send(413, { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' });
    return;
  }
  if (httpErr?.type === 'entity.parse.failed' || httpErr?.type === 'charset.unsupported') {
    send(400, { code: 'VALIDATION_ERROR', message: 'Malformed request body' });
    return;
  }

  // Unknown error: log server-side with correlation id, return a generic message.
  console.error(
    `[error] requestId=${req.requestId} ${req.method} ${req.path}`,
    env.NODE_ENV === 'production' ? sanitize(err) : err,
  );
  send(500, { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' });
}

function sanitize(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : 'unknown error';
}
