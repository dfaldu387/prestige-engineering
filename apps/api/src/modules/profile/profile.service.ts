import type { Request } from 'express';
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { ChangePasswordInput, PaginationMeta, ProfileUpdateInput, SessionItem } from '@abvigor/shared';
import { db, withTransaction } from '../../database/db.js';
import { admins, loginAttempts } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import { natural, sortOrder, type SortColumns } from '../../utils/query.js';
import { hashPassword, verifyPassword } from '../../utils/crypto.js';
import { logActivity } from '../../utils/audit.js';
import { paginationMeta } from '../../utils/response.js';
import { authRepository } from '../auth/auth.repository.js';
import { toAdminProfile } from '../admins/admin.mapper.js';
import { notify } from '../notifications/notification.service.js';
import { removeAvatar, storeAvatar } from './avatar.js';

async function requireAdmin(adminId: string) {
  const row = await authRepository.findAdminById(adminId);
  if (!row) throw errors.notFound('Profile');
  return row;
}

const LOGIN_SORT: SortColumns = {
  when: sql`${loginAttempts.createdAt}`,
  result: sql`case when ${loginAttempts.success} then '' else ${loginAttempts.failureReason} end`,
  ip: natural(sql`${loginAttempts.ipAddress}`),
};

export const profileService = {
  async getProfile(adminId: string) {
    return toAdminProfile(await requireAdmin(adminId));
  },

  async updateProfile(adminId: string, input: ProfileUpdateInput, req: Request) {
    const current = await requireAdmin(adminId);

    if (input.email !== current.email) {
      const [taken] = await db
        .select({ id: admins.id })
        .from(admins)
        .where(and(eq(admins.email, input.email), isNull(admins.deletedAt), ne(admins.id, adminId)))
        .limit(1);
      if (taken) throw errors.conflict('That email address is already in use');
    }

    const next: Record<'fullName' | 'email' | 'phone' | 'jobTitle' | 'department', string | null> = {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      jobTitle: input.jobTitle ?? null,
      department: input.department ?? null,
    };
    const changed = (Object.keys(next) as Array<keyof typeof next>).filter((k) => next[k] !== (current[k] ?? null));

    const updated = await withTransaction(async (tx) => {
      const [row] = await tx
        .update(admins)
        .set({
          fullName: input.fullName,
          email: input.email,
          phone: input.phone ?? null,
          jobTitle: input.jobTitle ?? null,
          department: input.department ?? null,
          updatedAt: new Date(),
        })
        .where(eq(admins.id, adminId))
        .returning();
      await logActivity(
        tx,
        {
          actorId: adminId,
          action: 'profile.updated',
          entityType: 'admin',
          entityId: adminId,
          metadata: { fields: changed },
        },
        req,
      );
      return row!;
    });
    return toAdminProfile(updated);
  },

  async changePassword(adminId: string, input: ChangePasswordInput, req: Request): Promise<void> {
    const current = await requireAdmin(adminId);
    const ok = await verifyPassword(input.currentPassword, current.passwordHash);
    if (!ok) {
      throw errors.validation('Current password is incorrect', [
        { path: 'currentPassword', message: 'Current password is incorrect' },
      ]);
    }
    const passwordHash = await hashPassword(input.newPassword);
    await withTransaction(async (tx) => {
      await authRepository.updatePasswordHash(adminId, passwordHash, tx);
      // Keep the session that made the change; sign out every other device.
      await authRepository.revokeAllSessionsForAdmin(adminId, 'password_changed', req.auth?.sessionId, tx);
      await logActivity(
        tx,
        { actorId: adminId, action: 'profile.password_changed', entityType: 'admin', entityId: adminId },
        req,
      );
      await notify(tx, adminId, {
        title: 'Password changed',
        body: 'Other sessions were signed out.',
        type: 'security',
      });
    });
  },

  async uploadAvatar(adminId: string, file: Express.Multer.File, req: Request) {
    const current = await requireAdmin(adminId);
    const avatarUrl = await storeAvatar(adminId, file);
    const [row] = await db
      .update(admins)
      .set({ avatarUrl, updatedAt: new Date() })
      .where(eq(admins.id, adminId))
      .returning();
    await removeAvatar(current.avatarUrl);
    await logActivity(
      db,
      { actorId: adminId, action: 'profile.avatar_updated', entityType: 'admin', entityId: adminId },
      req,
    );
    return toAdminProfile(row!);
  },

  async removeAvatar(adminId: string, req: Request) {
    const current = await requireAdmin(adminId);
    const [row] = await db
      .update(admins)
      .set({ avatarUrl: null, updatedAt: new Date() })
      .where(eq(admins.id, adminId))
      .returning();
    await removeAvatar(current.avatarUrl);
    await logActivity(
      db,
      { actorId: adminId, action: 'profile.avatar_removed', entityType: 'admin', entityId: adminId },
      req,
    );
    return toAdminProfile(row!);
  },

  async listSessions(adminId: string, currentSessionId: string): Promise<SessionItem[]> {
    const rows = await authRepository.listActiveSessions(adminId);
    return rows.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt?.toISOString() ?? null,
      expiresAt: s.expiresAt.toISOString(),
      isCurrent: s.id === currentSessionId,
    }));
  },

  /** Revokes one of the admin's own sessions. Ownership is enforced by the WHERE clause. */
  async revokeSession(adminId: string, sessionId: string, req: Request): Promise<void> {
    const sessions = await authRepository.listActiveSessions(adminId);
    if (!sessions.some((s) => s.id === sessionId)) throw errors.notFound('Session');
    await withTransaction(async (tx) => {
      await authRepository.revokeSession(sessionId, 'revoked_by_user', tx);
      await logActivity(
        tx,
        { actorId: adminId, action: 'session.revoked', entityType: 'session', entityId: sessionId },
        req,
      );
    });
  },

  async revokeOtherSessions(adminId: string, currentSessionId: string, req: Request): Promise<number> {
    return withTransaction(async (tx) => {
      const before = await authRepository.listActiveSessions(adminId);
      const others = before.filter((s) => s.id !== currentSessionId).length;
      await authRepository.revokeAllSessionsForAdmin(adminId, 'revoked_by_user', currentSessionId, tx);
      await logActivity(
        tx,
        {
          actorId: adminId,
          action: 'session.revoked_others',
          entityType: 'admin',
          entityId: adminId,
          metadata: { count: others },
        },
        req,
      );
      return others;
    });
  },

  async loginHistory(adminId: string, q: { page: number; pageSize: number; sortBy?: string; sortDir: 'asc' | 'desc' }) {
    const { page, pageSize } = q;
    const me = await requireAdmin(adminId);
    const where = or(eq(loginAttempts.adminId, adminId), eq(loginAttempts.email, me.email));
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(loginAttempts)
      .where(where);
    const rows = await db
      .select()
      .from(loginAttempts)
      .where(where)
      .orderBy(sortOrder(q, LOGIN_SORT, sql`${loginAttempts.createdAt} desc`))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const meta: PaginationMeta = paginationMeta(page, pageSize, Number(total));
    return {
      items: rows.map((r) => ({
        id: r.id,
        email: r.email,
        adminId: r.adminId,
        success: r.success,
        failureReason: r.failureReason,
        ipAddress: r.ipAddress,
        userAgent: r.userAgent,
        createdAt: r.createdAt.toISOString(),
      })),
      meta,
    };
  },

  async accountActivity(adminId: string) {
    const me = await requireAdmin(adminId);
    return {
      createdAt: me.createdAt.toISOString(),
      lastLoginAt: me.lastLoginAt?.toISOString() ?? null,
      passwordChangedAt: me.passwordChangedAt?.toISOString() ?? null,
    };
  },
};
