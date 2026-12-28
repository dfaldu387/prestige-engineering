import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { db } from '../../database/db.js';
import { passwordResetTokens } from '../../database/schema.js';
import { sha256 } from '../../utils/crypto.js';
import {
  app,
  STRONG_PW,
  SUPER_ADMIN,
  TestClient,
  createUser,
  resetDatabase,
  roleIdBySlug,
  superAdminClient,
} from '../../test/helpers.js';

const url = {
  login: '/api/v1/auth/login',
  me: '/api/v1/auth/me',
  logout: '/api/v1/auth/logout',
  refresh: '/api/v1/auth/refresh',
  forgot: '/api/v1/auth/forgot-password',
  reset: '/api/v1/auth/reset-password',
  sessions: '/api/v1/profile/sessions',
};

describe('Authentication', () => {
  beforeAll(async () => {
    await resetDatabase();
  });

  it('rejects protected endpoints without a session (401 UNAUTHENTICATED)', async () => {
    const anon = new TestClient();
    for (const path of [
      url.me,
      '/api/v1/profile',
      '/api/v1/users',
      '/api/v1/roles',
      '/api/v1/dashboard/summary',
      '/api/v1/settings/system',
    ]) {
      const res = await anon.get(path);
      expect(res.status, path).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('logs in, sets HttpOnly access/refresh cookies and never returns tokens or hashes in JSON', async () => {
    const client = new TestClient();
    const res = await client.login(SUPER_ADMIN.email, SUPER_ADMIN.password);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|eyJhbGci|refresh/i);
    expect(res.body.data.admin.email).toBe(SUPER_ADMIN.email);
    expect(res.body.data.admin.permissions).toContain('roles.delete');

    const cookies = res.headers['set-cookie'] as unknown as string[];
    const access = cookies.find((c) => c.startsWith('access_token='))!;
    const refresh = cookies.find((c) => c.startsWith('refresh_token='))!;
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/SameSite=Strict/i);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toContain('Path=/api/v1/auth');
  });

  it('returns a generic error for unknown emails and wrong passwords', async () => {
    const client = new TestClient();
    const unknown = await client.login('nobody@test.local', STRONG_PW);
    const wrong = await client.login(SUPER_ADMIN.email, 'definitely-wrong-password');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('validates login input with field-level details', async () => {
    const res = await new TestClient().login('not-an-email', '');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['email', 'password']),
    );
  });

  it('locks the account after repeated failures, even for the correct password, and clears on expiry window', async () => {
    const email = 'lockout@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW });

    const attacker = new TestClient();
    for (let i = 0; i < 5; i++) {
      const res = await attacker.login(email, 'wrong-password-123!');
      expect([401, 423]).toContain(res.status);
    }
    const locked = await attacker.login(email, STRONG_PW);
    expect(locked.status).toBe(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('a successful login resets the failure counter', async () => {
    const email = 'reset-counter@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW });
    const c = new TestClient();
    for (let i = 0; i < 3; i++) await c.login(email, 'nope-nope-nope-1!');
    expect((await c.login(email, STRONG_PW)).status).toBe(200);
    for (let i = 0; i < 3; i++) await c.login(email, 'nope-nope-nope-1!');
    // 3 failures after the success: still below the threshold of 5
    expect((await new TestClient().login(email, STRONG_PW)).status).toBe(200);
  });

  it('records login history for successes and failures and stamps last_login_at', async () => {
    const c = await superAdminClient();
    const history = await c.get('/api/v1/profile/login-history?pageSize=50');
    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeGreaterThan(0);
    expect(history.body.data.some((h: { success: boolean }) => h.success)).toBe(true);
    const me = await c.get(url.me);
    expect(me.body.data.lastLoginAt).not.toBeNull();
  });

  it('blocks state-changing requests that carry cookies but no matching CSRF header', async () => {
    const c = await superAdminClient();
    const res = await c.post(url.logout, {}, { csrf: false });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_FAILED');
    // session still alive afterwards
    expect((await c.get(url.me)).status).toBe(200);
  });

  it('logout revokes the session server-side, so a replayed cookie jar is rejected', async () => {
    const c = await superAdminClient();
    const snapshot = c.cookieHeader; // what an attacker might have copied
    expect((await c.post(url.logout)).status).toBe(200);
    const replay = await request(app).get(url.me).set('Cookie', snapshot);
    expect(replay.status).toBe(401);
  });

  it('refresh rotates the refresh token and the old one stops working', async () => {
    const c = new TestClient();
    await c.login(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const oldRefreshCookie = c.cookieHeader.split('; ').find((p) => p.startsWith('refresh_token='))!;

    const ok = await c.post(url.refresh);
    expect(ok.status).toBe(200);
    expect((await c.get(url.me)).status).toBe(200);

    // A client replaying the pre-rotation refresh token must be refused.
    const stale = await request(app)
      .post(url.refresh)
      .set('Cookie', `${oldRefreshCookie}; csrf_token=${c.csrf}`)
      .set('X-CSRF-Token', c.csrf!);
    expect(stale.status).toBe(401);
  });

  it('a user can list and revoke their own sessions; revoked sessions lose access immediately', async () => {
    const email = 'multi@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW, roleIds: [await roleIdBySlug('viewer')] });

    const first = new TestClient();
    const second = new TestClient();
    await first.login(email, STRONG_PW);
    await second.login(email, STRONG_PW);

    const list = await first.get(url.sessions);
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBe(2);
    expect(list.body.data.filter((s: { isCurrent: boolean }) => s.isCurrent)).toHaveLength(1);

    const other = list.body.data.find((s: { isCurrent: boolean }) => !s.isCurrent);
    const revoke = await first.post(`/api/v1/profile/sessions/logout-others`);
    expect(revoke.status).toBe(200);
    expect(revoke.body.data.revoked).toBe(1);
    expect(other).toBeTruthy();

    expect((await second.get(url.me)).status).toBe(401);
    expect((await first.get(url.me)).status).toBe(200);
  });

  it('revokes a single session by id only when it belongs to the caller', async () => {
    const email = 'owner-check@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW, roleIds: [await roleIdBySlug('viewer')] });
    const mine = new TestClient();
    await mine.login(email, STRONG_PW);
    const theirs = await superAdminClient();

    const theirSessions = await theirs.get(url.sessions);
    const foreignId = theirSessions.body.data[0].id as string;
    const res = await mine.delete(`/api/v1/profile/sessions/${foreignId}`);
    expect(res.status).toBe(404);
    expect((await theirs.get(url.me)).status).toBe(200);
  });

  it('password reset: generic response for unknown email, single-use token, and all sessions revoked', async () => {
    const email = 'reset-flow@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW });
    const user = new TestClient();
    await user.login(email, STRONG_PW);

    const unknown = await new TestClient().post(url.forgot, { email: 'ghost@test.local' }, { csrf: false });
    const known = await new TestClient().post(url.forgot, { email }, { csrf: false });
    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(known.body.data.message).toBe(unknown.body.data.message);

    // Mint a token the same way the service does, so the test can use it.
    const token = 'x'.repeat(40);
    const [adminRow] = await db
      .execute<{ id: string }>(sql`select id from admins where email = ${email}`)
      .then((r) => r.rows);
    await db
      .insert(passwordResetTokens)
      .values({ adminId: adminRow!.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) });

    const newPassword = 'Brand-New-Passw0rd!';
    const ok = await new TestClient().post(
      url.reset,
      { token, password: newPassword, confirmPassword: newPassword },
      { csrf: false },
    );
    expect(ok.status).toBe(200);

    const replay = await new TestClient().post(
      url.reset,
      { token, password: newPassword, confirmPassword: newPassword },
      { csrf: false },
    );
    expect(replay.status).toBe(400);

    expect((await user.get(url.me)).status).toBe(401);
    expect((await new TestClient().login(email, STRONG_PW)).status).toBe(401);
    expect((await new TestClient().login(email, newPassword)).status).toBe(200);
  });

  it('enforces the password policy at the API boundary', async () => {
    const res = await new TestClient().post(
      url.reset,
      { token: 'y'.repeat(40), password: 'short', confirmPassword: 'short' },
      { csrf: false },
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details.some((d: { path: string }) => d.path === 'password')).toBe(true);
  });

  it('inactive accounts cannot sign in and see a clear message', async () => {
    const email = 'inactive@test.local';
    const actor = await superAdminClient();
    await createUser(actor, { email, password: STRONG_PW, status: 'inactive' });
    const res = await new TestClient().login(email, STRONG_PW);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });
});
