import { and, eq, isNull, sql } from 'drizzle-orm';
import { PERMISSION_KEYS, SUPER_ADMIN_ROLE_SLUG } from '@abvigor/shared';
import { db } from '../../database/db.js';
import { adminRoles, admins, permissions, rolePermissions, roles } from '../../database/schema.js';

export interface AuthContext {
  adminId: string;
  sessionId: string;
  isSuperAdmin: boolean;
  roleSlugs: string[];
  permissions: ReadonlySet<string>;
}

export interface LoadedPrincipal {
  roles: Array<{ id: string; name: string; slug: string; isSystem: boolean; isActive: boolean }>;
  permissions: string[];
  isSuperAdmin: boolean;
}

/**
 * Resolves the effective permissions of an admin from the database.
 * Only ACTIVE roles that are not soft-deleted contribute. Super Admin is
 * an unrestricted bypass, so it always resolves to the full catalogue.
 */
export async function loadPrincipal(adminId: string): Promise<LoadedPrincipal> {
  const roleRows = await db
    .select({
      id: roles.id,
      name: roles.name,
      slug: roles.slug,
      isSystem: roles.isSystem,
      isActive: roles.isActive,
    })
    .from(adminRoles)
    .innerJoin(roles, eq(roles.id, adminRoles.roleId))
    .where(and(eq(adminRoles.adminId, adminId), isNull(roles.deletedAt)));

  const activeRoles = roleRows.filter((r) => r.isActive);
  const isSuperAdmin = activeRoles.some((r) => r.slug === SUPER_ADMIN_ROLE_SLUG);

  if (isSuperAdmin) {
    return { roles: roleRows, permissions: [...PERMISSION_KEYS], isSuperAdmin: true };
  }
  if (activeRoles.length === 0) {
    return { roles: roleRows, permissions: [], isSuperAdmin: false };
  }

  const permRows = await db
    .selectDistinct({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(
      sql`${rolePermissions.roleId} in (${sql.join(
        activeRoles.map((r) => sql`${r.id}`),
        sql`, `,
      )})`,
    );

  return {
    roles: roleRows,
    permissions: permRows.map((p) => p.key).sort(),
    isSuperAdmin: false,
  };
}

/** Whether a given admin is currently active (used by guards and the lock check). */
export async function isAdminActive(adminId: string): Promise<boolean> {
  const [row] = await db
    .select({ status: admins.status })
    .from(admins)
    .where(and(eq(admins.id, adminId), isNull(admins.deletedAt)))
    .limit(1);
  return row?.status === 'active';
}
