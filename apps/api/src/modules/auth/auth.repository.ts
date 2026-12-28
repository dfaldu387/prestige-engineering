import { and, desc, eq, gt, isNull, max, count, sql, lt } from 'drizzle-orm';
import { db, type Tx } from '../../database/db.js';
import { admins, loginAttempts, passwordResetTokens, sessions } from '../../database/schema.js';

type Executor = typeof db | Tx;

export const authRepository = {
  findActiveAdminByEmail(email: string) {
    return db
      .select()
      .from(admins)
      .where(and(eq(admins.email, email), isNull(admins.deletedAt)))
      .limit(1)
      .then((r) => r[0]);
  },

  findAdminById(id: string, executor: Executor = db) {
    return executor
      .select()
      .from(admins)
      .where(and(eq(admins.id, id), isNull(admins.deletedAt)))
      .limit(1)
      .then((r) => r[0]);
  },

  async countFailedLoginsSince(email: string, windowStart: Date): Promise<number> {
    const [{ lastSuccess }] = await db
      .select({ lastSuccess: max(loginAttempts.createdAt) })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.email, email), eq(loginAttempts.success, true)));
    const since = lastSuccess && lastSuccess > windowStart ? lastSuccess : windowStart;
    const [{ value }] = await db
      .select({ value: count() })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.email, email), eq(loginAttempts.success, false), gt(loginAttempts.createdAt, since)));
    return Number(value);
  },

  recordLoginAttempt(
    entry: {
      email: string;
      adminId: string | null;
      success: boolean;
      failureReason?: string;
      ipAddress: string | null;
      userAgent: string | null;
    },
    executor: Executor = db,
  ) {
    return executor.insert(loginAttempts).values({
      email: entry.email,
      adminId: entry.adminId,
      success: entry.success,
      failureReason: entry.failureReason ?? null,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
    });
  },

  createSession(
    values: {
      adminId: string;
      refreshTokenHash: string;
      expiresAt: Date;
      ipAddress: string | null;
      userAgent: string | null;
    },
    executor: Executor = db,
  ) {
    return executor
      .insert(sessions)
      .values({ ...values, lastUsedAt: new Date() })
      .returning({ id: sessions.id });
  },

  findActiveSessionByRefreshHash(hash: string) {
    return db
      .select({
        id: sessions.id,
        adminId: sessions.adminId,
        status: admins.status,
      })
      .from(sessions)
      .innerJoin(admins, eq(admins.id, sessions.adminId))
      .where(
        and(
          eq(sessions.refreshTokenHash, hash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
          isNull(admins.deletedAt),
        ),
      )
      .limit(1)
      .then((r) => r[0]);
  },

  rotateSession(sessionId: string, newHash: string, expiresAt: Date) {
    return db
      .update(sessions)
      .set({ refreshTokenHash: newHash, lastUsedAt: new Date(), expiresAt })
      .where(eq(sessions.id, sessionId));
  },

  revokeSession(sessionId: string, reason: string, executor: Executor = db) {
    return executor
      .update(sessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  },

  revokeAllSessionsForAdmin(adminId: string, reason: string, exceptSessionId?: string, executor: Executor = db) {
    const conditions = [eq(sessions.adminId, adminId), isNull(sessions.revokedAt)];
    if (exceptSessionId) conditions.push(sql`${sessions.id} <> ${exceptSessionId}`);
    return executor
      .update(sessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(...conditions));
  },

  listActiveSessions(adminId: string) {
    return db
      .select()
      .from(sessions)
      .where(and(eq(sessions.adminId, adminId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt));
  },

  updatePasswordHash(adminId: string, passwordHash: string, executor: Executor = db) {
    return executor
      .update(admins)
      .set({ passwordHash, passwordChangedAt: new Date(), updatedAt: new Date() })
      .where(eq(admins.id, adminId));
  },

  touchAdminLogin(adminId: string, executor: Executor = db) {
    return executor.update(admins).set({ lastLoginAt: new Date() }).where(eq(admins.id, adminId));
  },

  createResetToken(adminId: string, tokenHash: string, expiresAt: Date, executor: Executor = db) {
    return executor.insert(passwordResetTokens).values({ adminId, tokenHash, expiresAt });
  },

  findUsableResetToken(tokenHash: string) {
    return db
      .select({
        id: passwordResetTokens.id,
        adminId: passwordResetTokens.adminId,
      })
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1)
      .then((r) => r[0]);
  },

  markResetTokensUsed(adminId: string, executor: Executor = db) {
    return executor
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.adminId, adminId), isNull(passwordResetTokens.usedAt)));
  },

  deleteExpiredResetTokens(olderThan: Date) {
    return db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, olderThan));
  },
};
