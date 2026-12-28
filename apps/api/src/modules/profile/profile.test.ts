import { existsSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  STRONG_PW,
  TestClient,
  app,
  createUser,
  resetDatabase,
  roleIdBySlug,
  superAdminClient,
} from '../../test/helpers.js';

const PNG_1x1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a7b5f5a40000000049454e44ae426082',
  'hex',
);

describe('Profile, avatar, notifications and account security', () => {
  let actor: TestClient; // super admin
  let user: TestClient;
  let userId: string;
  const email = 'profile-owner@test.local';

  beforeAll(async () => {
    await resetDatabase();
    actor = await superAdminClient();
    const created = await createUser(actor, { email, roleIds: [await roleIdBySlug('viewer')] });
    userId = created.id;
    user = new TestClient();
    expect((await user.login(email, STRONG_PW)).status).toBe(200);
  });

  it('returns the profile without password material', async () => {
    const res = await user.get('/api/v1/profile');
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(email);
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/);
  });

  it('updates personal information and persists it', async () => {
    const res = await user.patch('/api/v1/profile', {
      fullName: 'Profile Owner',
      email,
      phone: '+91 98765 43210',
      jobTitle: 'Site Engineer',
      department: '',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.phone).toBe('+91 98765 43210');
    expect(res.body.data.department).toBeNull();

    const reread = await user.get('/api/v1/profile');
    expect(reread.body.data).toMatchObject({ fullName: 'Profile Owner', jobTitle: 'Site Engineer' });
  });

  it('validates profile input and rejects an email already taken by someone else', async () => {
    const bad = await user.patch('/api/v1/profile', { fullName: 'A', email: 'not-an-email' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['fullName', 'email']),
    );

    const taken = await user.patch('/api/v1/profile', { fullName: 'Profile Owner', email: 'staff-clash@test.local' });
    expect(taken.status).toBe(200);
    // the actor (super admin) owns super@test.local, so claiming that address must conflict
    const clash = await user.patch('/api/v1/profile', { fullName: 'Profile Owner', email: 'super@test.local' });
    expect(clash.status).toBe(409);
    await user.patch('/api/v1/profile', { fullName: 'Profile Owner', email });
  });

  it('change password: wrong current password is a field error, correct one rotates credentials', async () => {
    const other = new TestClient();
    await other.login(email, STRONG_PW); // a second device

    const wrong = await user.patch('/api/v1/profile/password', {
      currentPassword: 'not-my-password-1A!',
      newPassword: 'Another-Passw0rd!',
      confirmPassword: 'Another-Passw0rd!',
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details[0].path).toBe('currentPassword');

    const mismatch = await user.patch('/api/v1/profile/password', {
      currentPassword: STRONG_PW,
      newPassword: 'Another-Passw0rd!',
      confirmPassword: 'Different-Passw0rd!',
    });
    expect(mismatch.status).toBe(400);

    const ok = await user.patch('/api/v1/profile/password', {
      currentPassword: STRONG_PW,
      newPassword: 'Another-Passw0rd!',
      confirmPassword: 'Another-Passw0rd!',
    });
    expect(ok.status).toBe(200);

    // the other device is signed out, the current device keeps working
    expect((await other.get('/api/v1/auth/me')).status).toBe(401);
    expect((await user.get('/api/v1/auth/me')).status).toBe(200);
    expect((await new TestClient().login(email, STRONG_PW)).status).toBe(401);
    expect((await new TestClient().login(email, 'Another-Passw0rd!')).status).toBe(200);

    // restore the known password for the rest of the suite
    await user.patch('/api/v1/profile/password', {
      currentPassword: 'Another-Passw0rd!',
      newPassword: STRONG_PW,
      confirmPassword: STRONG_PW,
    });
  });

  it('password changes leave a notification for the account owner', async () => {
    const res = await user.get('/api/v1/notifications');
    expect(res.status).toBe(200);
    expect(res.body.data.unreadCount).toBeGreaterThanOrEqual(1);
    const first = res.body.data.items[0];
    expect(first.type).toBe('security');

    const mark = await user.post(`/api/v1/notifications/${first.id}/read`);
    expect(mark.status).toBe(200);
    const all = await user.post('/api/v1/notifications/read-all');
    expect(all.status).toBe(200);
    expect((await user.get('/api/v1/notifications')).body.data.unreadCount).toBe(0);
  });

  it('accepts a real PNG avatar, stores it under our naming scheme, and serves it safely', async () => {
    const res = await user.upload('/api/v1/profile/avatar', 'avatar', PNG_1x1, 'me.png', 'image/png');
    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toMatch(new RegExp(`^/uploads/avatars/${userId}-[A-Za-z0-9_-]+\\.png$`));

    const file = path.resolve(
      process.cwd(),
      process.env.UPLOAD_DIR!,
      'avatars',
      path.basename(res.body.data.avatarUrl),
    );
    expect(existsSync(file)).toBe(true);

    const served = await request(app).get(res.body.data.avatarUrl);
    expect(served.status).toBe(200);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('rejects a script disguised as an image (magic bytes are checked, not the file name)', async () => {
    const script = Buffer.from('<script>alert(1)</script>');
    const res = await user.upload('/api/v1/profile/avatar', 'avatar', script, 'evil.png', 'image/png');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects oversized avatars with 413', async () => {
    const big = Buffer.alloc(2 * 1024 * 1024 + 10, 0);
    big.set(PNG_1x1.subarray(0, 8), 0);
    const res = await user.upload('/api/v1/profile/avatar', 'avatar', big, 'big.png', 'image/png');
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('removes the avatar', async () => {
    const res = await user.delete('/api/v1/profile/avatar');
    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toBeNull();
  });

  it('exposes account activity and paginated login history', async () => {
    const activity = await user.get('/api/v1/profile/account-activity');
    expect(activity.body.data.createdAt).toBeTruthy();
    expect(activity.body.data.lastLoginAt).toBeTruthy();

    const history = await user.get('/api/v1/profile/login-history?page=1&pageSize=2');
    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeLessThanOrEqual(2);
    expect(history.body.meta).toMatchObject({ page: 1, pageSize: 2 });
  });

  it('an admin account with no profile.view permission is denied the profile page', async () => {
    const outsider = await createUser(actor, { email: 'no-profile@test.local', roleIds: [] });
    const client = new TestClient();
    await client.login('no-profile@test.local', STRONG_PW);
    expect((await client.get('/api/v1/profile')).status).toBe(403);
    expect(outsider.id).toBeTruthy();
  });

  it('super admin can still read their own profile and sessions', async () => {
    expect((await actor.get('/api/v1/profile/sessions')).status).toBe(200);
  });
});
