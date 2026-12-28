import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { FieldIssue } from '@abvigor/shared';
import { errors } from '../utils/errors.js';

export function toFieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map((i) => ({ path: i.path.map(String).join('.') || '(root)', message: i.message }));
}

/** Parses arbitrary input against a schema, throwing a 400 with field details on failure. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw errors.validation('Request validation failed', toFieldIssues(result.error));
  return result.data;
}

/** Validates `req.body` in place. Query and params are parsed in controllers with `parse`. */
export function validateBody<S extends z.ZodType>(schema: S) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.body = parse(schema, req.body ?? {});
    next();
  };
}
