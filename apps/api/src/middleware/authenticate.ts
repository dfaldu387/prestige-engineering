import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../database/db.js';
import { admins, sessions } from '../database/schema.js';
import { ACCESS_COOKIE } from '../utils/cookies.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { errors } from '../utils/errors.js';
import { loadPrincipal } from '../modules/rbac/principal.js';

function readAccessToken(req: Request): string | null {
  const bearer = req.get('authorization');
  if (bearer?.startsWith('Bearer ')) return bearer.slice(7).trim() || null;
  const cookie = req.cookies?.[ACCESS_COOKIE];
  return typeof cookie === 'string' && cookie.length > 0 ? cookie : null;
}

/**
 * Authenticates every protected request against the database, not just the JWT:
 *  - the JWT must be valid (signature, issuer, audience, expiry);
 *  - its session must still exist, be unrevoked and unexpired (instant revocation);
 *  - the admin must still exist and be active;
 *  - permissions are resolved fresh from role assignments on every request.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = readAccessToken(req);
  if (!token) throw errors.unauthenticated();

  const claims = verifyAccessToken(token);
  if (!claims) throw errors.unauthenticated('Your session is invalid or has expired');

  const [row] = await db
    .select({ sessionId: sessions.id, adminId: admins.id, status: admins.status })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
    .where(
      and(
        eq(sessions.id, claims.sid),
        eq(sessions.adminId, claims.sub),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
        isNull(admins.deletedAt),
      ),
    )
    .limit(1);

  if (!row) throw errors.unauthenticated('Your session has ended. Please sign in again.');
  if (row.status !== 'active') throw errors.inactive();

  const principal = await loadPrincipal(row.adminId);
  req.auth = {
    adminId: row.adminId,
    sessionId: row.sessionId,
    isSuperAdmin: principal.isSuperAdmin,
    roleSlugs: principal.roles.filter((r) => r.isActive).map((r) => r.slug),
    permissions: new Set(principal.permissions),
  };
  next();
}
