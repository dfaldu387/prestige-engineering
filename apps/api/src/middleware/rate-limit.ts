import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { errors } from '../utils/errors.js';

const handler = (_req: unknown, _res: unknown, next: (err: unknown) => void) => next(errors.rateLimited());

// The test suite runs many logins from one IP; limits are enforced in every other environment.
const skip = () => env.NODE_ENV === 'test';

/** Global ceiling for the whole API. */
export const apiRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler,
  skip,
});

/** Brute-force protection for login: per IP, on top of the per-account lockout. */
export const loginRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler,
  skip,
});

/** Password reset requests are expensive to abuse (they send email). */
export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler,
  skip,
});
