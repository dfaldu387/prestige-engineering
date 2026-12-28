import type { Request } from 'express';
import { and, asc, count, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  SUPER_ADMIN_ROLE_SLUG,
  type PaginationMeta,
  type RoleCreateInput,
  type RoleDetail,
  type RolePermissionsInput,
  type RoleUpdateInput,
} from '@abvigor/shared';
import { db, withTransaction, type Tx } from '../../database/db.js';
import { adminRoles, admins, permissions, rolePermissions, roles } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import { isUniqueViolation } from '../../utils/db-errors.js';
import { logActivity } from '../../utils/audit.js';
import { paginationMeta } from '../../utils/response.js';
import { assertCanGrant } from '../rbac/guards.js';

type RoleRow = typeof roles.$inferSelect;

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'role'
  );
}

async function uniqueSlug(base: string, tx: Tx | typeof db = db): Promise<string> {
  let candidate = base;
  let n = 2;
  for (;;) {
    const [hit] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.slug, candidate), isNull(roles.deletedAt)))
      .limit(1);
    if (!hit) return candidate;
    candidate = `${base}-${n++}`;
  }
}

async function findRole(id: string, tx: Tx | typeof db = db): Promise<RoleRow> {
  const [row] = await tx
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), isNull(roles.deletedAt)))
    .limit(1);
  if (!row) throw errors.notFound('Role');
  return row;
}

/** Resolves permission ids to rows and fails if any id is unknown. */
async function resolvePermissions(ids: string[], tx: Tx | typeof db = db) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const rows = await tx
    .select({ id: permissions.id, key: permissions.key })
    .from(permissions)
    .where(inArray(permissions.id, unique));
  if (rows.length !== unique.length) throw errors.validation('One or more permissions do not exist');
  return rows;
}

async function countAssignedAdmins(roleId: string, tx: Tx | typeof db = db): Promise<number> {
  const [{ value }] = await tx
    .select({ value: count() })
    .from(adminRoles)
    .innerJoin(admins, eq(admins.id, adminRoles.adminId))
    .where(and(eq(adminRoles.roleId, roleId), isNull(admins.deletedAt)));
  return Number(value);
}

async function buildDetail(role: RoleRow, tx: Tx | typeof db = db): Promise<RoleDetail> {
  const perms = await tx
    .select({
      id: permissions.id,
      key: permissions.key,
      module: permissions.module,
      action: permissions.action,
      category: permissions.category,
      label: permissions.label,
      description: permissions.description,
    })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(rolePermissions.roleId, role.id))
    .orderBy(asc(permissions.module), asc(permissions.action));
  const adminCount = await countAssignedAdmins(role.id, tx);
  return {
    id: role.id,
    name: role.name,
    slug: role.slug,
    description: role.description,
    isSystem: role.isSystem,
    isActive: role.isActive,
    isLocked: role.slug === SUPER_ADMIN_ROLE_SLUG,
    permissionIds: perms.map((p) => p.id),
    permissions: perms,
    permissionCount: perms.length,
    adminCount,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

export const rolesService = {
  async list(params: { page: number; pageSize: number; search: string; isActive?: boolean }) {
    const conditions = [isNull(roles.deletedAt)];
    if (params.search) {
      const term = `%${params.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      conditions.push(or(ilike(roles.name, term), ilike(roles.slug, term))!);
    }
    if (params.isActive !== undefined) conditions.push(eq(roles.isActive, params.isActive));
    const where = and(...conditions);

    const [{ value }] = await db.select({ value: count() }).from(roles).where(where);
    const rows = await db
      .select()
      .from(roles)
      .where(where)
      .orderBy(sql`${roles.isSystem} desc`, asc(roles.name))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);

    const ids = rows.map((r) => r.id);
    const permCounts = ids.length
      ? await db
          .select({ roleId: rolePermissions.roleId, value: count() })
          .from(rolePermissions)
          .where(inArray(rolePermissions.roleId, ids))
          .groupBy(rolePermissions.roleId)
      : [];
    const adminCounts = ids.length
      ? await db
          .select({ roleId: adminRoles.roleId, value: count() })
          .from(adminRoles)
          .innerJoin(admins, eq(admins.id, adminRoles.adminId))
          .where(and(inArray(adminRoles.roleId, ids), isNull(admins.deletedAt)))
          .groupBy(adminRoles.roleId)
      : [];
    const permMap = new Map(permCounts.map((p) => [p.roleId, Number(p.value)]));
    const adminMap = new Map(adminCounts.map((p) => [p.roleId, Number(p.value)]));

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      isSystem: r.isSystem,
      isActive: r.isActive,
      isLocked: r.slug === SUPER_ADMIN_ROLE_SLUG,
      permissionCount: permMap.get(r.id) ?? 0,
      adminCount: adminMap.get(r.id) ?? 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
    const meta: PaginationMeta = paginationMeta(params.page, params.pageSize, Number(value));
    return { items, meta };
  },

  async get(id: string): Promise<RoleDetail> {
    return buildDetail(await findRole(id));
  },

  async create(input: RoleCreateInput, req: Request): Promise<RoleDetail> {
    const perms = await resolvePermissions(input.permissionIds);
    assertCanGrant(
      req,
      perms.map((p) => p.key),
    );

    try {
      return await withTransaction(async (tx) => {
        const slug = await uniqueSlug(slugify(input.name), tx);
        const [role] = await tx
          .insert(roles)
          .values({
            name: input.name,
            slug,
            description: input.description ?? null,
            isActive: input.isActive,
            isSystem: false,
          })
          .returning();
        if (perms.length) {
          await tx.insert(rolePermissions).values(perms.map((p) => ({ roleId: role!.id, permissionId: p.id })));
        }
        await logActivity(
          tx,
          {
            actorId: req.auth!.adminId,
            action: 'role.created',
            entityType: 'role',
            entityId: role!.id,
            metadata: { name: role!.name, permissions: perms.map((p) => p.key) },
          },
          req,
        );
        return buildDetail(role!, tx);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw errors.conflict('A role with this name already exists');
      throw err;
    }
  },

  async update(id: string, input: RoleUpdateInput, req: Request): Promise<RoleDetail> {
    const existing = await findRole(id);
    const locked = existing.slug === SUPER_ADMIN_ROLE_SLUG;
    if (
      locked &&
      ((input.name !== undefined && input.name !== existing.name) ||
        (input.isActive !== undefined && input.isActive !== existing.isActive))
    ) {
      throw errors.conflict('The Super Admin role is locked and cannot be renamed or deactivated');
    }

    try {
      return await withTransaction(async (tx) => {
        const changes: Record<string, unknown> = {};
        if (input.name !== undefined && input.name !== existing.name)
          changes.name = { from: existing.name, to: input.name };
        if (input.description !== undefined && input.description !== existing.description) changes.description = true;
        if (input.isActive !== undefined && input.isActive !== existing.isActive)
          changes.isActive = { from: existing.isActive, to: input.isActive };

        const [row] = await tx
          .update(roles)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description ?? null } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            updatedAt: new Date(),
          })
          .where(eq(roles.id, id))
          .returning();

        if (Object.keys(changes).length > 0) {
          await logActivity(
            tx,
            {
              actorId: req.auth!.adminId,
              action: 'role.updated',
              entityType: 'role',
              entityId: id,
              metadata: { changes },
            },
            req,
          );
        }
        return buildDetail(row!, tx);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw errors.conflict('A role with this name already exists');
      throw err;
    }
  },

  async remove(id: string, req: Request): Promise<void> {
    const existing = await findRole(id);
    if (existing.isSystem) throw errors.conflict('System roles cannot be deleted. You can deactivate them instead.');

    await withTransaction(async (tx) => {
      const assigned = await countAssignedAdmins(id, tx);
      if (assigned > 0) {
        throw errors.conflict(`This role is assigned to ${assigned} admin(s). Unassign them before deleting.`);
      }
      await tx.delete(adminRoles).where(eq(adminRoles.roleId, id));
      await tx
        .update(roles)
        .set({ deletedAt: new Date(), isActive: false, updatedAt: new Date() })
        .where(eq(roles.id, id));
      await logActivity(
        tx,
        {
          actorId: req.auth!.adminId,
          action: 'role.deleted',
          entityType: 'role',
          entityId: id,
          metadata: { name: existing.name },
        },
        req,
      );
    });
  },

  /**
   * Replaces a role's permission set. Returns the diff so the UI can show what
   * changed. Enforces anti-escalation: only permissions the actor already holds
   * can be added (Super Admin is exempt).
   */
  async setPermissions(id: string, input: RolePermissionsInput, req: Request) {
    const existing = await findRole(id);
    if (existing.slug === SUPER_ADMIN_ROLE_SLUG) {
      throw errors.conflict('The Super Admin role always holds every permission and cannot be edited');
    }

    const target = await resolvePermissions(input.permissionIds);
    const currentRows = await db
      .select({ permissionId: rolePermissions.permissionId, key: permissions.key })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(rolePermissions.roleId, id));

    const currentIds = new Set(currentRows.map((r) => r.permissionId));
    const targetIds = new Set(target.map((p) => p.id));
    const added = target.filter((p) => !currentIds.has(p.id));
    const removed = currentRows.filter((r) => !targetIds.has(r.permissionId));

    assertCanGrant(
      req,
      added.map((p) => p.key),
    );

    await withTransaction(async (tx) => {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
      if (target.length) {
        await tx.insert(rolePermissions).values(target.map((p) => ({ roleId: id, permissionId: p.id })));
      }
      await tx.update(roles).set({ updatedAt: new Date() }).where(eq(roles.id, id));
      await logActivity(
        tx,
        {
          actorId: req.auth!.adminId,
          action: 'role.permissions_updated',
          entityType: 'role',
          entityId: id,
          metadata: {
            added: added.map((p) => p.key),
            removed: removed.map((r) => r.key),
            total: target.length,
          },
        },
        req,
      );
    });

    return {
      role: await buildDetail(existing),
      added: added.map((p) => p.key),
      removed: removed.map((r) => r.key),
    };
  },
};
