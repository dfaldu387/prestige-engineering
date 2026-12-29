import type { Request } from 'express';
import { and, asc, count, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  SUPER_ADMIN_ROLE_SLUG,
  type AdminListItem,
  type PaginationMeta,
  type UserCreateInput,
  type UserUpdateInput,
} from '@abvigor/shared';
import { db, withTransaction, type Tx } from '../../database/db.js';
import { adminRoles, admins, roles, sessions } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import { natural, sortOrder, type SortColumns } from '../../utils/query.js';
import { isUniqueViolation } from '../../utils/db-errors.js';
import { hashPassword } from '../../utils/crypto.js';
import { logActivity } from '../../utils/audit.js';
import { paginationMeta } from '../../utils/response.js';
import { toAdminProfile } from '../admins/admin.mapper.js';
import {
  assertCanGrant,
  assertSuperAdminInvariant,
  isSuperAdminAdmin,
  permissionKeysForRoles,
  roleIdsExistAndAreActive,
} from '../rbac/guards.js';
import { authRepository } from '../auth/auth.repository.js';

/** Whitelist of sortable columns. Anything else falls back to createdAt. */
const SORTABLE: SortColumns = {
  fullName: natural(sql`${admins.fullName}`),
  email: sql`lower(${admins.email})`,
  createdAt: sql`${admins.createdAt}`,
  lastLoginAt: sql`${admins.lastLoginAt}`,
  status: sql`${admins.status}`,
  roles: sql`(select string_agg(r.name, ', ' order by r.name) from admin_roles x join roles r on r.id = x.role_id
    where x.admin_id = ${admins.id} and r.deleted_at is null)`,
};

async function rolesForAdmins(adminIds: string[]) {
  if (adminIds.length === 0) return new Map<string, AdminListItem['roles']>();
  const rows = await db
    .select({
      adminId: adminRoles.adminId,
      id: roles.id,
      name: roles.name,
      slug: roles.slug,
      isSystem: roles.isSystem,
      isActive: roles.isActive,
    })
    .from(adminRoles)
    .innerJoin(roles, eq(roles.id, adminRoles.roleId))
    .where(and(inArray(adminRoles.adminId, adminIds), isNull(roles.deletedAt)))
    .orderBy(asc(roles.name));
  const map = new Map<string, AdminListItem['roles']>();
  for (const r of rows) {
    const list = map.get(r.adminId) ?? [];
    list.push({ id: r.id, name: r.name, slug: r.slug, isSystem: r.isSystem, isActive: r.isActive });
    map.set(r.adminId, list);
  }
  return map;
}

async function toListItem(
  row: typeof admins.$inferSelect,
  roleMap?: Map<string, AdminListItem['roles']>,
): Promise<AdminListItem> {
  const rolesList = roleMap?.get(row.id) ?? (await rolesForAdmins([row.id])).get(row.id) ?? [];
  return { ...toAdminProfile(row), roles: rolesList };
}

async function findUser(id: string, tx: Tx | typeof db = db) {
  const [row] = await tx
    .select()
    .from(admins)
    .where(and(eq(admins.id, id), isNull(admins.deletedAt)))
    .limit(1);
  if (!row) throw errors.notFound('User');
  return row;
}

async function currentRoleIds(adminId: string, tx: Tx | typeof db = db): Promise<string[]> {
  const rows = await tx
    .select({ roleId: adminRoles.roleId })
    .from(adminRoles)
    .innerJoin(roles, eq(roles.id, adminRoles.roleId))
    .where(and(eq(adminRoles.adminId, adminId), isNull(roles.deletedAt)));
  return rows.map((r) => r.roleId);
}

async function superRoleIdsIn(roleIds: string[], tx: Tx | typeof db = db): Promise<boolean> {
  if (roleIds.length === 0) return false;
  const rows = await tx
    .select({ slug: roles.slug })
    .from(roles)
    .where(and(inArray(roles.id, roleIds), eq(roles.slug, SUPER_ADMIN_ROLE_SLUG)));
  return rows.length > 0;
}

export const usersService = {
  async list(params: {
    page: number;
    pageSize: number;
    search: string;
    status?: 'active' | 'inactive';
    roleId?: string;
    sortBy?: string;
    sortDir: 'asc' | 'desc';
  }) {
    const conditions: SQL[] = [isNull(admins.deletedAt)];
    if (params.search) {
      const term = `%${params.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      conditions.push(or(ilike(admins.fullName, term), ilike(admins.email, term))!);
    }
    if (params.status) conditions.push(eq(admins.status, params.status));
    if (params.roleId) {
      conditions.push(
        sql`exists (select 1 from ${adminRoles} where ${adminRoles.adminId} = ${admins.id} and ${adminRoles.roleId} = ${params.roleId})`,
      );
    }
    const where = and(...conditions);

    const [{ value }] = await db.select({ value: count() }).from(admins).where(where);
    const rows = await db
      .select()
      .from(admins)
      .where(where)
      .orderBy(sortOrder(params, SORTABLE, sql`${admins.createdAt} desc, ${admins.id}`))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);

    const roleMap = await rolesForAdmins(rows.map((r) => r.id));
    const items = rows.map((r) => ({ ...toAdminProfile(r), roles: roleMap.get(r.id) ?? [] }));
    const meta: PaginationMeta = paginationMeta(params.page, params.pageSize, Number(value));
    return { items, meta };
  },

  async get(id: string): Promise<AdminListItem> {
    return toListItem(await findUser(id));
  },

  async create(input: UserCreateInput, req: Request): Promise<AdminListItem> {
    const actor = req.auth!;
    const targetRoles = await roleIdsExistAndAreActive(input.roleIds);
    const grantedKeys = await permissionKeysForRoles(input.roleIds);
    assertCanGrant(req, grantedKeys);

    const passwordHash = await hashPassword(input.password);
    try {
      return await withTransaction(async (tx) => {
        const [row] = await tx
          .insert(admins)
          .values({
            email: input.email,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            jobTitle: input.jobTitle ?? null,
            department: input.department ?? null,
            status: input.status,
            passwordChangedAt: new Date(),
          })
          .returning();
        if (targetRoles.length) {
          await tx
            .insert(adminRoles)
            .values(targetRoles.map((r) => ({ adminId: row!.id, roleId: r.id, assignedBy: actor.adminId })));
        }
        await logActivity(
          tx,
          {
            actorId: actor.adminId,
            action: 'user.created',
            entityType: 'admin',
            entityId: row!.id,
            metadata: { email: row!.email, status: row!.status, roleIds: input.roleIds },
          },
          req,
        );
        return toListItem(row!);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw errors.conflict('An admin with this email already exists');
      throw err;
    }
  },

  async update(id: string, input: UserUpdateInput, req: Request): Promise<AdminListItem> {
    const actor = req.auth!;
    const isSelf = id === actor.adminId;
    const target = await findUser(id);
    const targetIsSuper = await isSuperAdminAdmin(id);

    if (targetIsSuper && !actor.isSuperAdmin) {
      throw errors.forbidden('Only a Super Admin can modify another Super Admin');
    }
    if (input.password && isSelf) throw errors.conflict('Change your own password on your profile page');
    // Either one lets the actor sign in as this user, so they must already hold everything the user may do.
    if (input.password || (input.email !== undefined && input.email !== target.email && !isSelf))
      assertCanGrant(req, await permissionKeysForRoles(await currentRoleIds(id)));
    const passwordHash = input.password ? await hashPassword(input.password) : null;
    if (input.status === 'inactive' && isSelf) {
      throw errors.conflict('You cannot deactivate your own account');
    }
    if (input.email !== undefined && input.email !== target.email) {
      const [taken] = await db
        .select({ id: admins.id })
        .from(admins)
        .where(and(eq(admins.email, input.email), isNull(admins.deletedAt), sql`${admins.id} <> ${id}`))
        .limit(1);
      if (taken) throw errors.conflict('An admin with this email already exists');
    }

    let newRoleIds: string[] | undefined;
    let addedRoleIds: string[] = [];
    let removedRoleIds: string[] = [];
    if (input.roleIds !== undefined) {
      const requested = await roleIdsExistAndAreActive(input.roleIds);
      newRoleIds = requested.map((r) => r.id);
      const existing = await currentRoleIds(id);
      addedRoleIds = newRoleIds.filter((r) => !existing.includes(r));
      removedRoleIds = existing.filter((r) => !newRoleIds!.includes(r));
      if (addedRoleIds.length) {
        assertCanGrant(req, await permissionKeysForRoles(addedRoleIds));
      }
    }

    const statusAfter = input.status ?? target.status;
    const superAfter = newRoleIds !== undefined ? await superRoleIdsIn(newRoleIds) : targetIsSuper;
    const willRemainSuper = statusAfter === 'active' && superAfter;

    const updated = await withTransaction(async (tx) => {
      if (targetIsSuper) await assertSuperAdminInvariant(tx, id, willRemainSuper);

      const changes: Record<string, unknown> = {};
      const set: Partial<typeof admins.$inferInsert> = { updatedAt: new Date() };
      if (input.fullName !== undefined && input.fullName !== target.fullName) {
        set.fullName = input.fullName;
        changes.fullName = true;
      }
      if (input.email !== undefined && input.email !== target.email) {
        set.email = input.email;
        changes.email = { from: target.email, to: input.email };
      }
      if (input.phone !== undefined) {
        set.phone = input.phone ?? null;
        changes.phone = true;
      }
      if (input.jobTitle !== undefined) {
        set.jobTitle = input.jobTitle ?? null;
        changes.jobTitle = true;
      }
      if (input.department !== undefined) {
        set.department = input.department ?? null;
        changes.department = true;
      }
      if (input.status !== undefined && input.status !== target.status) {
        set.status = input.status;
        changes.status = { from: target.status, to: input.status };
      }

      const [row] = await tx.update(admins).set(set).where(eq(admins.id, id)).returning();

      if (newRoleIds !== undefined && (addedRoleIds.length || removedRoleIds.length)) {
        await tx.delete(adminRoles).where(eq(adminRoles.adminId, id));
        if (newRoleIds.length) {
          await tx
            .insert(adminRoles)
            .values(newRoleIds.map((roleId) => ({ adminId: id, roleId, assignedBy: actor.adminId })));
        }
        changes.roles = { added: addedRoleIds, removed: removedRoleIds };
      }

      if (passwordHash) {
        await authRepository.updatePasswordHash(id, passwordHash, tx);
        await authRepository.markResetTokensUsed(id, tx);
        await authRepository.revokeAllSessionsForAdmin(id, 'password_reset', undefined, tx);
        changes.password = true;
      }
      if (statusAfter === 'inactive') {
        await authRepository.revokeAllSessionsForAdmin(id, 'account_deactivated', undefined, tx);
      }

      if (Object.keys(changes).length > 0) {
        await logActivity(
          tx,
          { actorId: actor.adminId, action: 'user.updated', entityType: 'admin', entityId: id, metadata: { changes } },
          req,
        );
      }
      return row!;
    });

    return toListItem(updated);
  },

  async remove(id: string, req: Request): Promise<void> {
    const actor = req.auth!;
    if (id === actor.adminId) throw errors.conflict('You cannot delete your own account');
    const target = await findUser(id);
    const targetIsSuper = await isSuperAdminAdmin(id);
    if (targetIsSuper && !actor.isSuperAdmin) {
      throw errors.forbidden('Only a Super Admin can delete another Super Admin');
    }

    await withTransaction(async (tx) => {
      if (targetIsSuper) await assertSuperAdminInvariant(tx, id, false);
      await tx
        .update(admins)
        .set({ deletedAt: new Date(), status: 'inactive', updatedAt: new Date() })
        .where(eq(admins.id, id));
      await tx.delete(adminRoles).where(eq(adminRoles.adminId, id));
      await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: 'account_deleted' })
        .where(and(eq(sessions.adminId, id), isNull(sessions.revokedAt)));
      await logActivity(
        tx,
        {
          actorId: actor.adminId,
          action: 'user.deleted',
          entityType: 'admin',
          entityId: id,
          metadata: { email: target.email },
        },
        req,
      );
    });
  },
};
