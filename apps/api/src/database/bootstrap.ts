import { and, eq, isNull } from 'drizzle-orm';
import {
  DEFAULT_ROLES,
  DEFAULT_PROCESSES,
  PERMISSION_DEFINITIONS,
  SUPER_ADMIN_ROLE_SLUG,
  resolveDefaultRolePermissions,
} from '@abvigor/shared';
import { db, type Tx } from './db.js';
import { permissions, processes, rolePermissions, roles } from './schema.js';

/**
 * Idempotent catalogue + default role bootstrap. Safe to run on every deploy:
 *  - permissions are upserted by key;
 *  - default roles are created when missing (existing custom edits are kept);
 *  - permissions new to the catalogue are granted to the default roles that list them;
 *  - the Super Admin role is always re-synchronised to the full catalogue.
 */
export async function ensureCatalogAndDefaultRoles(
  executor: typeof db | Tx = db,
): Promise<{ permissions: number; roles: number }> {
  const known = new Set((await executor.select({ key: permissions.key }).from(permissions)).map((p) => p.key));
  const newKeys = PERMISSION_DEFINITIONS.map((d) => d.key).filter((k) => !known.has(k));

  for (const def of PERMISSION_DEFINITIONS) {
    await executor
      .insert(permissions)
      .values({
        key: def.key,
        module: def.module,
        action: def.action,
        category: def.category,
        label: def.label,
        description: def.description,
      })
      .onConflictDoUpdate({
        target: permissions.key,
        set: {
          module: def.module,
          action: def.action,
          category: def.category,
          label: def.label,
          description: def.description,
          updatedAt: new Date(),
        },
      });
  }

  const permRows = await executor.select({ id: permissions.id, key: permissions.key }).from(permissions);
  const idByKey = new Map(permRows.map((p) => [p.key, p.id]));

  let createdRoles = 0;
  for (const def of DEFAULT_ROLES) {
    let [role] = await executor
      .select()
      .from(roles)
      .where(and(eq(roles.slug, def.slug), isNull(roles.deletedAt)))
      .limit(1);

    if (!role) {
      [role] = await executor
        .insert(roles)
        .values({ name: def.name, slug: def.slug, description: def.description, isSystem: true, isActive: true })
        .returning();
      createdRoles++;
      const keys = resolveDefaultRolePermissions(def);
      const rows = keys.map((k) => idByKey.get(k)).filter((v): v is string => Boolean(v));
      if (rows.length) {
        await executor
          .insert(rolePermissions)
          .values(rows.map((permissionId) => ({ roleId: role!.id, permissionId })))
          .onConflictDoNothing();
      }
    } else {
      // Only keys that did not exist before this run, so permissions an admin removed stay removed.
      const defaults = resolveDefaultRolePermissions(def);
      const added = newKeys.filter((k) => defaults.includes(k)).map((k) => idByKey.get(k)!);
      if (added.length) {
        await executor
          .insert(rolePermissions)
          .values(added.map((permissionId) => ({ roleId: role!.id, permissionId })))
          .onConflictDoNothing();
      }
    }

    if (def.slug === SUPER_ADMIN_ROLE_SLUG) {
      // The Super Admin role is locked to every permission in the catalogue.
      const allIds = [...idByKey.values()];
      await executor.delete(rolePermissions).where(eq(rolePermissions.roleId, role!.id));
      if (allIds.length) {
        await executor
          .insert(rolePermissions)
          .values(allIds.map((permissionId) => ({ roleId: role!.id, permissionId })))
          .onConflictDoNothing();
      }
    }
  }

  // Starter process list, only while it is empty: a process deleted later stays deleted.
  if ((await executor.select({ id: processes.id }).from(processes).limit(1)).length === 0) {
    await executor
      .insert(processes)
      .values(DEFAULT_PROCESSES.map((name, i) => ({ name, category: 'Jobwork / Production', sequence: i + 1 })));
  }

  // Sanity: default role keys must exist in the catalogue.
  const unknown = DEFAULT_ROLES.flatMap((r) => resolveDefaultRolePermissions(r)).filter((k) => !idByKey.has(k));
  if (unknown.length) {
    throw new Error(`Default roles reference unknown permissions: ${[...new Set(unknown)].join(', ')}`);
  }

  return { permissions: idByKey.size, roles: createdRoles };
}

export async function findSuperAdminRoleId(executor: typeof db | Tx = db): Promise<string | null> {
  const [row] = await executor
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.slug, SUPER_ADMIN_ROLE_SLUG), isNull(roles.deletedAt), eq(roles.isActive, true)))
    .limit(1);
  return row?.id ?? null;
}
