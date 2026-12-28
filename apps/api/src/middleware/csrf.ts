import type { NextFunction, Request, Response } from 'express';
import { ACCESS_COOKIE, CSRF_COOKIE, CSRF_HEADER, REFRESH_COOKIE } from '../utils/cookies.js';
import { errors } from '../utils/errors.js';
import { safeEqual } from '../utils/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Routes that are called before any cookie exists or that carry their own
 * proof (a single-use token in the body) and therefore need no CSRF check.
 */
// Paths are relative to the /api/v1 mount point.
const EXEMPT_PATHS = new Set(['/auth/login', '/auth/forgot-password', '/auth/reset-password']);

/**
 * Double-submit cookie CSRF protection. Enforced for any state-changing request
 * that carries ambient credentials (auth cookies). The header must match the
 * csrf_token cookie. SameSite=Strict cookies are an additional layer, not a replacement.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || EXEMPT_PATHS.has(req.path)) return next();

  const hasAmbientCredentials = Boolean(req.cookies?.[ACCESS_COOKIE] || req.cookies?.[REFRESH_COOKIE]);
  if (!hasAmbientCredentials) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);
  if (typeof cookieToken !== 'string' || typeof headerToken !== 'string') throw errors.csrf();
  if (!safeEqual(cookieToken, headerToken)) throw errors.csrf();
  next();
}
