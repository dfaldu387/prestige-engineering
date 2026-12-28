import { and, count, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import type { ActivityItem, DashboardSummary, LoginHistoryItem, PaginationMeta } from '@abvigor/shared';
import { db } from '../../database/db.js';
import { activityLogs, adminRoles, admins, loginAttempts, permissions, roles } from '../../database/schema.js';
import { paginationMeta } from '../../utils/response.js';

export type DateRange = '7d' | '30d' | '90d';

const RANGE_DAYS: Record<DateRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

function rangeStart(range: DateRange): Date {
  return new Date(Date.now() - RANGE_DAYS[range] * 24 * 60 * 60_000);
}

export const dashboardService = {
  async summary(range: DateRange): Promise<DashboardSummary> {
    const since = rangeStart(range);

    const [adminTotals] = await db
      .select({
        total: count(),
        active: sql<number>`count(*) filter (where ${admins.status} = 'active')::int`,
        inactive: sql<number>`count(*) filter (where ${admins.status} = 'inactive')::int`,
      })
      .from(admins)
      .where(isNull(admins.deletedAt));

    const [roleTotal] = await db.select({ value: count() }).from(roles).where(isNull(roles.deletedAt));
    const [permTotal] = await db.select({ value: count() }).from(permissions);

    const [loginTotals] = await db
      .select({
        successful: sql<number>`count(*) filter (where ${loginAttempts.success})::int`,
        failed: sql<number>`count(*) filter (where not ${loginAttempts.success})::int`,
      })
      .from(loginAttempts)
      .where(gte(loginAttempts.createdAt, since));

    const roleRows = await db
      .select({
        roleId: roles.id,
        name: roles.name,
        count: sql<number>`count(${adminRoles.adminId})::int`,
      })
      .from(roles)
      .leftJoin(adminRoles, eq(adminRoles.roleId, roles.id))
      .leftJoin(admins, and(eq(admins.id, adminRoles.adminId), isNull(admins.deletedAt)))
      .where(isNull(roles.deletedAt))
      .groupBy(roles.id, roles.name)
      .orderBy(desc(sql`count(${adminRoles.adminId})`), roles.name);

    const statusCounts = [
      { status: 'active' as const, count: Number(adminTotals?.active ?? 0) },
      { status: 'inactive' as const, count: Number(adminTotals?.inactive ?? 0) },
    ];

    return {
      range,
      totals: {
        adminUsers: Number(adminTotals?.total ?? 0),
        activeUsers: Number(adminTotals?.active ?? 0),
        inactiveUsers: Number(adminTotals?.inactive ?? 0),
        roles: Number(roleTotal?.value ?? 0),
        permissions: Number(permTotal?.value ?? 0),
      },
      recentLogins: {
        successful: Number(loginTotals?.successful ?? 0),
        failed: Number(loginTotals?.failed ?? 0),
      },
      roleDistribution: roleRows.map((r) => ({ roleId: r.roleId, name: r.name, count: Number(r.count) })),
      statusOverview: statusCounts,
    };
  },

  async activity(params: { page: number; pageSize: number; range: DateRange }) {
    const where = gte(activityLogs.createdAt, rangeStart(params.range));
    const [{ value }] = await db.select({ value: count() }).from(activityLogs).where(where);
    const rows = await db
      .select({
        id: activityLogs.id,
        actorId: activityLogs.actorId,
        actorName: admins.fullName,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        metadata: activityLogs.metadata,
        ipAddress: activityLogs.ipAddress,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(admins, eq(admins.id, activityLogs.actorId))
      .where(where)
      .orderBy(desc(activityLogs.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);

    const items: ActivityItem[] = rows.map((r) => ({
      id: r.id,
      actorId: r.actorId,
      actorName: r.actorName,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      metadata: (r.metadata as Record<string, unknown> | null) ?? null,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt.toISOString(),
    }));
    const meta: PaginationMeta = paginationMeta(params.page, params.pageSize, Number(value));
    return { items, meta };
  },

  async loginHistory(params: { page: number; pageSize: number; range: DateRange; outcome?: 'success' | 'failed' }) {
    const conditions = [gte(loginAttempts.createdAt, rangeStart(params.range))];
    if (params.outcome === 'success') conditions.push(eq(loginAttempts.success, true));
    if (params.outcome === 'failed') conditions.push(eq(loginAttempts.success, false));
    const where = and(...conditions);

    const [{ value }] = await db.select({ value: count() }).from(loginAttempts).where(where);
    const rows = await db
      .select()
      .from(loginAttempts)
      .where(where)
      .orderBy(desc(loginAttempts.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);

    const items: LoginHistoryItem[] = rows.map((r) => ({
      id: r.id,
      email: r.email,
      adminId: r.adminId,
      success: r.success,
      failureReason: r.failureReason,
      ipAddress: r.ipAddress,
      userAgent: r.userAgent,
      createdAt: r.createdAt.toISOString(),
    }));
    const meta: PaginationMeta = paginationMeta(params.page, params.pageSize, Number(value));
    return { items, meta };
  },
};
