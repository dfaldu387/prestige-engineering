import type { Request } from 'express';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { SUPER_ADMIN_ROLE_SLUG } from '@abvigor/shared';
import { db, type Tx } from '../../database/db.js';
import { adminRoles, permissions, rolePermissions, roles } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';

/** Permission keys granted by a set of role ids (ignores soft-deleted roles). */
export async function permissionKeysForRoles(roleIds: string[], executor: typeof db | Tx = db): Promise<Set<string>> {
  if (roleIds.length === 0) return new Set();
  const rows = await executor
    .selectDistinct({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
    .where(and(inArray(rolePermissions.roleId, roleIds), isNull(roles.deletedAt)));
  return new Set(rows.map((r) => r.key));
}

/**
 * Anti-escalation rule: an actor may only grant permissions they already hold.
 * Super Admin holds everything, so it bypasses the check.
 */
export function assertCanGrant(req: Request, grantedKeys: Iterable<string>): void {
  if (!req.auth) throw errors.unauthenticated();
  if (req.auth.isSuperAdmin) return;
  const missing = [...grantedKeys].filter((k) => !req.auth!.permissions.has(k));
  if (missing.length > 0) {
    throw errors.forbidden(`You cannot grant permissions you do not hold: ${missing.join(', ')}`);
  }
}

export async function isSuperAdminAdmin(adminId: string, executor: typeof db | Tx = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: adminRoles.adminId })
    .from(adminRoles)
    .innerJoin(roles, eq(roles.id, adminRoles.roleId))
    .where(
      and(
        eq(adminRoles.adminId, adminId),
        eq(roles.slug, SUPER_ADMIN_ROLE_SLUG),
        eq(roles.isActive, true),
        isNull(roles.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Locks every active Super Admin row (SELECT ... FOR UPDATE) and returns their ids.
 * Concurrent requests that would remove the last Super Admin serialize on these
 * locks, so the "at least one Super Admin" invariant holds under races.
 */
export async function lockActiveSuperAdmins(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select a.id
    from admins a
    inner join admin_roles ar on ar.admin_id = a.id
    inner join roles r on r.id = ar.role_id
    where r.slug = ${SUPER_ADMIN_ROLE_SLUG}
      and r.is_active = true
      and r.deleted_at is null
      and a.status = 'active'
      and a.deleted_at is null
    order by a.id
    for update of a
  `);
  return rows.rows.map((r) => r.id);
}

/**
 * Throws LAST_SUPER_ADMIN when `adminId` is currently a Super Admin and the
 * pending change would remove that status while no other active Super Admin exists.
 * Must be called inside the transaction that performs the change.
 */
export async function assertSuperAdminInvariant(tx: Tx, adminId: string, willRemainSuperAdmin: boolean): Promise<void> {
  if (willRemainSuperAdmin) return;
  const isSuper = await isSuperAdminAdmin(adminId, tx);
  if (!isSuper) return;
  const lockedIds = await lockActiveSuperAdmins(tx);
  const others = lockedIds.filter((id) => id !== adminId);
  if (others.length === 0) throw errors.lastSuperAdmin();
}

export async function roleIdsExistAndAreActive(roleIds: string[], executor: typeof db | Tx = db) {
  if (roleIds.length === 0) return [];
  const rows = await executor
    .select({ id: roles.id, slug: roles.slug, isActive: roles.isActive })
    .from(roles)
    .where(and(inArray(roles.id, roleIds), isNull(roles.deletedAt)));
  if (rows.length !== new Set(roleIds).size) {
    throw errors.validation('One or more roles do not exist');
  }
  if (rows.some((r) => !r.isActive)) {
    throw errors.validation('Inactive roles cannot be assigned');
  }
  return rows;
}
