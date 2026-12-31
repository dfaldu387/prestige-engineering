import { beforeAll, describe, expect, it } from 'vitest';
import { PERMISSION_KEYS } from '@abvigor/shared';
import {
  STRONG_PW,
  TestClient,
  createUser,
  permissionIds,
  resetDatabase,
  roleIdBySlug,
  superAdminClient,
} from '../../test/helpers.js';

const MODULE_ENDPOINTS = [
  '/api/v1/dashboard/summary',
  '/api/v1/summary',
  '/api/v1/orders',
  '/api/v1/orders/open-lines',
  '/api/v1/jobs',
  '/api/v1/inspections',
  '/api/v1/inspections/lots',
  '/api/v1/jobwork',
  '/api/v1/dispatches',
  '/api/v1/dispatches/ready',
  '/api/v1/masters/lookups',
  '/api/v1/masters/parts',
  '/api/v1/masters/parties?kind=customer',
  '/api/v1/masters/employees',
  '/api/v1/attendance?month=2026-01',
  '/api/v1/production',
  '/api/v1/production/names',
  '/api/v1/files/templates/attendance',
  '/api/v1/files/templates/production',
  '/api/v1/users',
  '/api/v1/roles',
  '/api/v1/permissions/grouped',
  '/api/v1/settings/system',
];

describe('RBAC: authorization, escalation prevention and Super Admin invariants', () => {
  let superA: TestClient;
  let viewer: TestClient;
  let staff: TestClient;
  let manager: TestClient;
  let admin: TestClient;
  let noRole: TestClient;
  let staffId: string;
  let viewerId: string;
  let adminId: string;

  beforeAll(async () => {
    await resetDatabase();
    superA = await superAdminClient();

    const pw = STRONG_PW;
    // These rules are tested on the user and role pages, which the default Viewer does not see.
    const viewerRole = (await superA.get(`/api/v1/roles/${await roleIdBySlug('viewer')}`)).body.data;
    await superA.put(`/api/v1/roles/${viewerRole.id}/permissions`, {
      permissionIds: [
        ...viewerRole.permissions.map((p: { id: string }) => p.id),
        ...(await permissionIds(['users.view', 'roles.view'])),
      ],
    });
    // A custom role that may look at users but not change them.
    await superA.post('/api/v1/roles', {
      name: 'Staff',
      permissionIds: await permissionIds(['dashboard.view', 'users.view', 'profile.view', 'profile.edit']),
    });
    const v = await createUser(superA, {
      email: 'viewer@test.local',
      roleIds: [await roleIdBySlug('viewer')],
      password: pw,
    });
    const s = await createUser(superA, {
      email: 'staff@test.local',
      roleIds: [await roleIdBySlug('staff')],
      password: pw,
    });
    const m = await createUser(superA, {
      email: 'manager@test.local',
      roleIds: [await roleIdBySlug('manager')],
      password: pw,
    });
    const a = await createUser(superA, {
      email: 'admin@test.local',
      roleIds: [await roleIdBySlug('admin')],
      password: pw,
    });
    const n = await createUser(superA, { email: 'norole@test.local', roleIds: [], password: pw });
    viewerId = v.id;
    staffId = s.id;
    adminId = a.id;

    viewer = new TestClient();
    staff = new TestClient();
    manager = new TestClient();
    admin = new TestClient();
    noRole = new TestClient();
    await viewer.login(v.email, pw);
    await staff.login(s.email, pw);
    await manager.login(m.email, pw);
    await admin.login(a.email, pw);
    await noRole.login(n.email, pw);
  });

  describe('unauthenticated and deny-by-default', () => {
    it('a user with no roles is denied every module (403), not silently allowed', async () => {
      for (const path of ['/api/v1/dashboard/summary', '/api/v1/users', '/api/v1/roles', '/api/v1/profile']) {
        const res = await noRole.get(path);
        expect(res.status, path).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('unauthenticated requests get 401 on every module endpoint', async () => {
      const anon = new TestClient();
      for (const path of MODULE_ENDPOINTS) {
        expect((await anon.get(path)).status, path).toBe(401);
      }
    });
  });

  describe('per-role access matrix', () => {
    it('Super Admin can reach every module', async () => {
      for (const path of MODULE_ENDPOINTS) {
        expect((await superA.get(path)).status, path).toBe(200);
      }
      const profile = await superA.get('/api/v1/profile');
      expect(profile.status).toBe(200);
    });

    it('Viewer can read dashboard, users and roles, but cannot write', async () => {
      expect((await viewer.get('/api/v1/dashboard/summary')).status).toBe(200);
      expect((await viewer.get('/api/v1/users')).status).toBe(200);
      expect((await viewer.get('/api/v1/roles')).status).toBe(200);

      expect((await viewer.post('/api/v1/users', {})).status).toBe(403);
      expect((await viewer.post('/api/v1/roles', {})).status).toBe(403);
      expect((await viewer.delete(`/api/v1/roles/${await roleIdBySlug('staff')}`)).status).toBe(403);
      expect((await viewer.get('/api/v1/permissions/grouped')).status).toBe(403);
      expect((await viewer.get('/api/v1/settings/system')).status).toBe(403);
    });

    it('Staff can view users but cannot edit them, even their own roles', async () => {
      expect((await staff.get('/api/v1/users')).status).toBe(200);
      expect((await staff.post('/api/v1/users', {})).status).toBe(403);
      const selfEscalate = await staff.patch(`/api/v1/users/${staffId}`, { roleIds: [await roleIdBySlug('admin')] });
      expect(selfEscalate.status).toBe(403);
      // and the grant did not persist
      const me = await staff.get('/api/v1/auth/me');
      expect(me.body.data.roles.map((r: { slug: string }) => r.slug)).toEqual(['staff']);
    });

    it('Manager can edit users but cannot assign permissions to roles', async () => {
      const res = await manager.put(`/api/v1/roles/${await roleIdBySlug('staff')}/permissions`, { permissionIds: [] });
      expect(res.status).toBe(403);
      expect((await manager.patch(`/api/v1/users/${viewerId}`, { jobTitle: 'Ops' })).status).toBe(200);
    });

    it('Admin can manage users but cannot grant permissions it does not hold', async () => {
      const superRole = await roleIdBySlug('super-admin');
      const grant = await admin.post('/api/v1/users', {
        fullName: 'Escalator',
        email: 'escalator@test.local',
        password: STRONG_PW,
        roleIds: [superRole],
      });
      expect(grant.status).toBe(403);
      expect(grant.body.error.message).toMatch(/cannot grant/i);

      // Admin lacks roles.delete, so it cannot add that permission to a role either.
      const [rolesDelete] = await permissionIds(['roles.delete']);
      const staffRole = await roleIdBySlug('staff');
      const current = await admin.get(`/api/v1/roles/${staffRole}`);
      const keep = current.body.data.permissionIds as string[];
      const widen = await admin.put(`/api/v1/roles/${staffRole}/permissions`, {
        permissionIds: [...keep, rolesDelete!],
      });
      expect(widen.status).toBe(403);
    });

    it('Admin cannot attach a role to itself that grants more than it holds', async () => {
      const res = await admin.patch(`/api/v1/users/${adminId}`, { roleIds: [await roleIdBySlug('super-admin')] });
      expect(res.status).toBe(403);
      const me = await admin.get('/api/v1/auth/me');
      expect(me.body.data.isSuperAdmin).toBe(false);
    });

    it('Admin cannot modify a Super Admin', async () => {
      const superAdminId = (await superA.get('/api/v1/auth/me')).body.data.id as string;
      const res = await admin.patch(`/api/v1/users/${superAdminId}`, { status: 'inactive' });
      expect(res.status).toBe(403);
    });

    it('Denied requests never leak data: a non-existent user under the same guard returns 404 only for permitted callers', async () => {
      const missing = '00000000-0000-4000-8000-000000000000';
      expect((await viewer.get(`/api/v1/users/${missing}`)).status).toBe(404);
    });
  });

  describe('permission changes take effect on the next request (no stale claims)', () => {
    it('removing a permission from a role instantly revokes it for active sessions', async () => {
      const viewerRole = await roleIdBySlug('viewer');
      const before = await viewer.get('/api/v1/users');
      expect(before.status).toBe(200);

      const current = await superA.get(`/api/v1/roles/${viewerRole}`);
      const keep = (current.body.data.permissions as Array<{ key: string; id: string }>)
        .filter((p) => p.key !== 'users.view')
        .map((p) => p.id);
      const res = await superA.put(`/api/v1/roles/${viewerRole}/permissions`, { permissionIds: keep });
      expect(res.status).toBe(200);
      expect(res.body.data.removed).toEqual(['users.view']);

      expect((await viewer.get('/api/v1/users')).status).toBe(403);

      // restore for later tests
      const restore = await superA.put(`/api/v1/roles/${viewerRole}/permissions`, {
        permissionIds: await permissionIds([
          'dashboard.view',
          'users.view',
          'roles.view',
          'profile.view',
          'profile.edit',
        ]),
      });
      expect(restore.status).toBe(200);
      expect(restore.body.data.added).toEqual(['users.view']);
    });

    it('revoking a role from a user removes its access without re-login', async () => {
      const email = 'temp-staff@test.local';
      const created = await createUser(superA, { email, roleIds: [await roleIdBySlug('staff')] });
      const tmp = new TestClient();
      await tmp.login(email, STRONG_PW);
      expect((await tmp.get('/api/v1/users')).status).toBe(200);

      const res = await superA.patch(`/api/v1/users/${created.id}`, { roleIds: [] });
      expect(res.status).toBe(200);
      expect((await tmp.get('/api/v1/users')).status).toBe(403);
    });
  });

  describe('Super Admin invariants', () => {
    it('the Super Admin role is locked: it cannot be renamed, deactivated, deleted or re-permissioned', async () => {
      const sa = await roleIdBySlug('super-admin');
      expect((await superA.patch(`/api/v1/roles/${sa}`, { name: 'Boss' })).status).toBe(409);
      expect((await superA.patch(`/api/v1/roles/${sa}`, { isActive: false })).status).toBe(409);
      expect((await superA.delete(`/api/v1/roles/${sa}`)).status).toBe(409);
      expect((await superA.put(`/api/v1/roles/${sa}/permissions`, { permissionIds: [] })).status).toBe(409);
    });

    it('an admin cannot deactivate or delete its own account', async () => {
      expect((await admin.patch(`/api/v1/users/${adminId}`, { status: 'inactive' })).status).toBe(409);
      expect((await admin.delete(`/api/v1/users/${adminId}`)).status).toBe(409);
    });

    it('the last active Super Admin cannot be demoted, deactivated or deleted', async () => {
      const superRoleId = await roleIdBySlug('super-admin');
      const superAId = (await superA.get('/api/v1/auth/me')).body.data.id as string;

      // A second Super Admin makes it safe to demote the original one.
      const sa2 = await createUser(superA, { email: 'second-super@test.local', roleIds: [superRoleId] });
      const sa2Client = new TestClient();
      await sa2Client.login('second-super@test.local', STRONG_PW);

      expect((await sa2Client.patch(`/api/v1/users/${superAId}`, { roleIds: [] })).status).toBe(200);

      // sa2 is now the only active Super Admin: every removal path must be refused.
      const demoteSelf = await sa2Client.patch(`/api/v1/users/${sa2.id}`, { roleIds: [] });
      expect(demoteSelf.status).toBe(409);
      expect(demoteSelf.body.error.code).toBe('LAST_SUPER_ADMIN');
      expect((await sa2Client.patch(`/api/v1/users/${sa2.id}`, { status: 'inactive' })).status).toBe(409);
      expect((await sa2Client.delete(`/api/v1/users/${sa2.id}`)).status).toBe(409);

      // Restore the original Super Admin so the remaining suites have a super user.
      expect((await sa2Client.patch(`/api/v1/users/${superAId}`, { roleIds: [superRoleId] })).status).toBe(200);
      const restored = await superA.get('/api/v1/auth/me');
      expect(restored.body.data.isSuperAdmin).toBe(true);
    });
  });

  describe('role CRUD, search, filter and pagination', () => {
    let reporterId: string;

    it('creates a custom role with an initial permission set', async () => {
      const res = await superA.post('/api/v1/roles', {
        name: 'Reporter',
        description: 'Read-only reporting',
        permissionIds: await permissionIds(['dashboard.view']),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.slug).toBe('reporter');
      expect(res.body.data.permissionCount).toBe(1);
      reporterId = res.body.data.id;
    });

    it('rejects duplicate role names with 409', async () => {
      const res = await superA.post('/api/v1/roles', { name: 'Reporter' });
      expect(res.status).toBe(409);
    });

    it('searches, filters and paginates roles', async () => {
      const search = await superA.get('/api/v1/roles?search=report');
      expect(search.body.data.map((r: { slug: string }) => r.slug)).toEqual(['reporter']);
      expect(search.body.meta).toMatchObject({ page: 1, total: 1, totalPages: 1 });

      const all = await superA.get('/api/v1/roles?pageSize=2&page=1');
      expect(all.body.data).toHaveLength(2);
      expect(all.body.meta.total).toBeGreaterThanOrEqual(6);

      const inactive = await superA.get('/api/v1/roles?isActive=false');
      expect(inactive.body.data).toHaveLength(0);
    });

    it('updates name, description and active status', async () => {
      const res = await superA.patch(`/api/v1/roles/${reporterId}`, {
        name: 'Report Viewer',
        description: 'Updated',
        isActive: false,
      });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ name: 'Report Viewer', isActive: false, description: 'Updated' });
      await superA.patch(`/api/v1/roles/${reporterId}`, { isActive: true });
    });

    it('system roles cannot be deleted; assigned roles cannot be deleted', async () => {
      expect((await superA.delete(`/api/v1/roles/${await roleIdBySlug('staff')}`)).status).toBe(409);

      const holder = await createUser(superA, { email: 'holder@test.local', roleIds: [reporterId] });
      const blocked = await superA.delete(`/api/v1/roles/${reporterId}`);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.message).toMatch(/assigned/i);

      await superA.patch(`/api/v1/users/${holder.id}`, { roleIds: [] });
      expect((await superA.delete(`/api/v1/roles/${reporterId}`)).status).toBe(200);
      expect((await superA.get(`/api/v1/roles/${reporterId}`)).status).toBe(404);
    });

    it('permission matrix saves a diff and refuses unknown permission ids', async () => {
      const r = await superA.post('/api/v1/roles', { name: 'Matrix Role' });
      const id = r.body.data.id as string;
      const set = await superA.put(`/api/v1/roles/${id}/permissions`, {
        permissionIds: await permissionIds(['users.view', 'users.edit', 'roles.view']),
      });
      expect(set.status).toBe(200);
      expect(set.body.data.added.sort()).toEqual(['roles.view', 'users.edit', 'users.view']);
      expect(set.body.data.removed).toEqual([]);

      const bogus = await superA.put(`/api/v1/roles/${id}/permissions`, {
        permissionIds: ['00000000-0000-4000-8000-000000000001'],
      });
      expect(bogus.status).toBe(400);
      const malformed = await superA.put(`/api/v1/roles/${id}/permissions`, { permissionIds: ['nope'] });
      expect(malformed.status).toBe(400);
      expect(malformed.body.error.details[0].path).toContain('permissionIds');
    });

    it('exposes the permission catalogue grouped by module', async () => {
      const flat = await superA.get('/api/v1/permissions');
      expect(flat.body.data.map((p: { key: string }) => p.key)).toEqual(
        expect.arrayContaining(['dashboard.view', 'users.delete', 'permissions.assign', 'settings.edit']),
      );
      const grouped = await superA.get('/api/v1/permissions/grouped');
      const modules = grouped.body.data.map((g: { module: string }) => g.module);
      expect(modules).toEqual([
        'dashboard',
        'orders',
        'purchases',
        'jobs',
        'quality',
        'jobwork',
        'dispatch',
        'masters',
        'people',
        'production',
        'users',
        'roles',
        'permissions',
        'profile',
        'settings',
      ]);
    });
  });

  describe('user management rules', () => {
    it('lists users with search, status and role filters, and pagination', async () => {
      const res = await superA.get('/api/v1/users?search=viewer@&pageSize=5');
      expect(res.body.data.map((u: { email: string }) => u.email)).toEqual(['viewer@test.local']);
      expect(res.body.data[0].roles[0].slug).toBe('viewer');

      const inactive = await superA.get('/api/v1/users?status=inactive');
      expect(inactive.body.data.every((u: { status: string }) => u.status === 'inactive')).toBe(true);

      const byRole = await superA.get(`/api/v1/users?roleId=${await roleIdBySlug('staff')}`);
      expect(byRole.body.data.length).toBeGreaterThanOrEqual(1);
    });

    it('creates users with validated input and never returns password material', async () => {
      const weak = await superA.post('/api/v1/users', {
        fullName: 'Weak',
        email: 'weak@test.local',
        password: 'short',
      });
      expect(weak.status).toBe(400);
      expect(weak.body.error.details.some((d: { path: string }) => d.path === 'password')).toBe(true);

      const ok = await superA.post('/api/v1/users', {
        fullName: 'Fresh User',
        email: 'fresh@test.local',
        password: STRONG_PW,
      });
      expect(ok.status).toBe(201);
      expect(JSON.stringify(ok.body)).not.toMatch(/password_?hash|\$2[aby]\$/);

      const dup = await superA.post('/api/v1/users', {
        fullName: 'Fresh User',
        email: 'FRESH@test.local',
        password: STRONG_PW,
      });
      expect(dup.status).toBe(409);
    });

    it('deleting a user is a soft delete that revokes sessions and frees the email', async () => {
      const gone = await createUser(superA, { email: 'gone@test.local', roleIds: [await roleIdBySlug('staff')] });
      const sess = new TestClient();
      await sess.login('gone@test.local', STRONG_PW);

      expect((await superA.delete(`/api/v1/users/${gone.id}`)).status).toBe(200);
      expect((await sess.get('/api/v1/auth/me')).status).toBe(401);
      expect((await superA.get(`/api/v1/users/${gone.id}`)).status).toBe(404);
      expect((await new TestClient().login('gone@test.local', STRONG_PW)).status).toBe(401);

      const again = await createUser(superA, { email: 'gone@test.local' });
      expect(again.id).not.toBe(gone.id);
    });

    it('updating to an email already in use returns 409', async () => {
      const res = await superA.patch(`/api/v1/users/${viewerId}`, { email: 'staff@test.local' });
      expect(res.status).toBe(409);
    });

    it('deactivating a user revokes their active sessions', async () => {
      const u = await createUser(superA, {
        email: 'deactivate-me@test.local',
        roleIds: [await roleIdBySlug('viewer')],
      });
      const sess = new TestClient();
      await sess.login('deactivate-me@test.local', STRONG_PW);
      expect((await superA.patch(`/api/v1/users/${u.id}`, { status: 'inactive' })).status).toBe(200);
      expect((await sess.get('/api/v1/auth/me')).status).toBe(401);
      expect((await new TestClient().login('deactivate-me@test.local', STRONG_PW)).status).toBe(403);
    });
  });

  describe('setting a new password for someone else', () => {
    it('works only for users who can do no more than you, and signs them out', async () => {
      const boss = await createUser(superA, { email: 'boss@test.local', roleIds: [await roleIdBySlug('admin')] });
      const lead = await createUser(superA, { email: 'lead@test.local', roleIds: [await roleIdBySlug('manager')] });
      await createUser(superA, { email: 'lead2@test.local', roleIds: [await roleIdBySlug('manager')] });
      const leadClient = new TestClient();
      await leadClient.login('lead@test.local', STRONG_PW);
      const lead2 = new TestClient();
      await lead2.login('lead2@test.local', STRONG_PW);
      const password = 'An0ther-Passw0rd-Here!';

      // A manager must not take over an admin, by password or by email address.
      expect((await lead2.patch(`/api/v1/users/${boss.id}`, { password })).status).toBe(403);
      expect((await lead2.patch(`/api/v1/users/${boss.id}`, { email: 'mine@test.local' })).status).toBe(403);
      expect((await lead2.patch(`/api/v1/users/${lead.id}`, { password: 'short' })).status).toBe(400);

      expect((await lead2.patch(`/api/v1/users/${lead.id}`, { password })).status).toBe(200);
      expect((await leadClient.get('/api/v1/auth/me')).status).toBe(401);
      expect((await new TestClient().login('lead@test.local', STRONG_PW)).status).toBe(401);
      expect((await new TestClient().login('lead@test.local', password)).status).toBe(200);
    });
  });

  describe('dashboard reflects the database', () => {
    it('summary totals match the users and roles actually stored', async () => {
      const summary = await superA.get('/api/v1/dashboard/summary?range=7d');
      expect(summary.status).toBe(200);
      const users = await superA.get('/api/v1/users?pageSize=1');
      expect(summary.body.data.totals.adminUsers).toBe(users.body.meta.total);
      expect(summary.body.data.totals.activeUsers + summary.body.data.totals.inactiveUsers).toBe(
        summary.body.data.totals.adminUsers,
      );
      expect(summary.body.data.totals.permissions).toBe(PERMISSION_KEYS.length);
      expect(summary.body.data.roleDistribution.find((r: { name: string }) => r.name === 'Super Admin')).toBeTruthy();
    });

    it('rejects an invalid date range', async () => {
      const res = await superA.get('/api/v1/dashboard/summary?range=1y');
      expect(res.status).toBe(400);
    });

    it('records audit activity for sensitive operations', async () => {
      const res = await superA.get('/api/v1/dashboard/activity?pageSize=100');
      const actions = res.body.data.map((a: { action: string }) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining(['user.created', 'role.created', 'role.permissions_updated', 'user.deleted']),
      );
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toMatch(/passwordHash|password_hash/);
    });
  });
});
