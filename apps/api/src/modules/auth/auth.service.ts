import type { Request } from 'express';
import type { CurrentAdmin, ForgotPasswordInput, LoginInput, ResetPasswordInput } from '@abvigor/shared';
import { env } from '../../config/env.js';
import { db, withTransaction } from '../../database/db.js';
import { errors } from '../../utils/errors.js';
import { dummyPasswordHash, hashPassword, randomToken, sha256, verifyPassword } from '../../utils/crypto.js';
import { signAccessToken } from '../../utils/jwt.js';
import { logActivity, clientIp, userAgentOf } from '../../utils/audit.js';
import { sendMail } from '../../utils/mailer.js';
import { loadPrincipal } from '../rbac/principal.js';
import { toAdminProfile } from '../admins/admin.mapper.js';
import { notify } from '../notifications/notification.service.js';
import { authRepository } from './auth.repository.js';

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  admin: CurrentAdmin;
}

const minutes = (n: number) => n * 60_000;
const refreshExpiry = () => new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000);

/** Creates a new session row (refresh token stored as digest only) and an access token bound to it. */
async function createSessionTokens(adminId: string, req: Request) {
  const refreshToken = randomToken(48);
  const expiresAt = refreshExpiry();
  const [session] = await authRepository.createSession({
    adminId,
    refreshTokenHash: sha256(refreshToken),
    expiresAt,
    ipAddress: clientIp(req),
    userAgent: userAgentOf(req),
  });
  return { refreshToken, accessToken: signAccessToken({ sub: adminId, sid: session!.id }), sessionId: session!.id };
}

export async function buildCurrentAdmin(adminId: string): Promise<CurrentAdmin> {
  const row = await authRepository.findAdminById(adminId);
  if (!row) throw errors.unauthenticated();
  const principal = await loadPrincipal(adminId);
  return {
    ...toAdminProfile(row),
    roles: principal.roles.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      isSystem: r.isSystem,
      isActive: r.isActive,
    })),
    permissions: principal.permissions,
    isSuperAdmin: principal.isSuperAdmin,
  };
}

/**
 * Account lockout: an account is locked when it accumulates
 * LOGIN_MAX_FAILED_ATTEMPTS failures within the lockout window. A successful
 * login resets the counter. Lockout is keyed on the email, so it applies
 * regardless of IP and does not reveal whether the account exists.
 */
async function assertNotLocked(email: string): Promise<void> {
  const failures = await authRepository.countFailedLoginsSince(
    email,
    new Date(Date.now() - minutes(env.LOGIN_LOCKOUT_MINUTES)),
  );
  if (failures >= env.LOGIN_MAX_FAILED_ATTEMPTS) throw errors.locked(env.LOGIN_LOCKOUT_MINUTES);
}

export const authService = {
  async login(input: LoginInput, req: Request): Promise<IssuedSession> {
    const email = input.email;
    const ipAddress = clientIp(req);
    const userAgent = userAgentOf(req);

    await assertNotLocked(email);

    const admin = await authRepository.findActiveAdminByEmail(email);
    if (!admin) {
      // Burn comparable CPU time so response timing does not reveal account existence.
      await verifyPassword(input.password, await dummyPasswordHash());
      await authRepository.recordLoginAttempt({
        email,
        adminId: null,
        success: false,
        failureReason: 'unknown_account',
        ipAddress,
        userAgent,
      });
      throw errors.invalidCredentials();
    }

    const passwordOk = await verifyPassword(input.password, admin.passwordHash);
    if (!passwordOk) {
      await authRepository.recordLoginAttempt({
        email,
        adminId: admin.id,
        success: false,
        failureReason: 'bad_password',
        ipAddress,
        userAgent,
      });
      await assertNotLocked(email); // if this failure tipped the account over the limit, say so
      throw errors.invalidCredentials();
    }

    if (admin.status !== 'active') {
      await authRepository.recordLoginAttempt({
        email,
        adminId: admin.id,
        success: false,
        failureReason: 'inactive',
        ipAddress,
        userAgent,
      });
      throw errors.inactive();
    }

    const issued = await withTransaction(async (tx) => {
      const tokens = await createSessionTokens(admin.id, req);
      await authRepository.touchAdminLogin(admin.id, tx);
      await authRepository.recordLoginAttempt({ email, adminId: admin.id, success: true, ipAddress, userAgent }, tx);
      await logActivity(tx, { actorId: admin.id, action: 'auth.login', entityType: 'admin', entityId: admin.id }, req);
      return tokens;
    });

    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      admin: await buildCurrentAdmin(admin.id),
    };
  },

  /** Rotates the refresh token: the old value stops working the moment a new one is issued. */
  async refresh(refreshToken: string): Promise<Omit<IssuedSession, 'admin'>> {
    const session = await authRepository.findActiveSessionByRefreshHash(sha256(refreshToken));
    if (!session || session.status !== 'active') {
      throw errors.unauthenticated('Your session has ended. Please sign in again.');
    }
    const newRefresh = randomToken(48);
    await authRepository.rotateSession(session.id, sha256(newRefresh), refreshExpiry());
    return {
      accessToken: signAccessToken({ sub: session.adminId, sid: session.id }),
      refreshToken: newRefresh,
    };
  },

  async logout(adminId: string, sessionId: string, req: Request): Promise<void> {
    await withTransaction(async (tx) => {
      await authRepository.revokeSession(sessionId, 'logout', tx);
      await logActivity(
        tx,
        { actorId: adminId, action: 'auth.logout', entityType: 'session', entityId: sessionId },
        req,
      );
    });
  },

  /**
   * Always resolves the same way to the caller, whether or not the account exists,
   * so the endpoint cannot be used to enumerate admin emails.
   */
  async requestPasswordReset(input: ForgotPasswordInput, req: Request): Promise<void> {
    const admin = await authRepository.findActiveAdminByEmail(input.email);
    if (!admin) return;

    const token = randomToken(32);
    await authRepository.createResetToken(
      admin.id,
      sha256(token),
      new Date(Date.now() + minutes(env.PASSWORD_RESET_TTL_MINUTES)),
    );
    const link = `${env.WEB_ORIGIN.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;

    await logActivity(
      db,
      { actorId: admin.id, action: 'auth.password_reset_requested', entityType: 'admin', entityId: admin.id },
      req,
    );

    // A failed email is logged, never returned: an error here would tell outsiders that the account exists.
    await sendMail({
      to: admin.email,
      subject: `Reset your ${env.APP_NAME} admin password`,
      text: `We received a request to reset your password.\n\nReset link (valid ${env.PASSWORD_RESET_TTL_MINUTES} minutes):\n${link}\n\nIf you did not request this, you can ignore this email.`,
    }).catch((err: Error) => console.error(`[auth] reset email not sent: ${err.message}`));
  },

  async resetPassword(input: ResetPasswordInput, req: Request): Promise<void> {
    const record = await authRepository.findUsableResetToken(sha256(input.token));
    if (!record) throw errors.validation('This reset link is invalid or has expired');

    const admin = await authRepository.findAdminById(record.adminId);
    if (!admin || admin.status !== 'active') throw errors.validation('This reset link is invalid or has expired');

    const passwordHash = await hashPassword(input.password);
    await withTransaction(async (tx) => {
      await authRepository.updatePasswordHash(admin.id, passwordHash, tx);
      await authRepository.markResetTokensUsed(admin.id, tx);
      await authRepository.revokeAllSessionsForAdmin(admin.id, 'password_reset', undefined, tx);
      await logActivity(
        tx,
        { actorId: admin.id, action: 'auth.password_reset', entityType: 'admin', entityId: admin.id },
        req,
      );
      await notify(tx, admin.id, {
        title: 'Password changed',
        body: 'Your password was reset. All sessions were signed out.',
        type: 'security',
      });
    });
  },
};
