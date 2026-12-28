import { and, desc, eq, isNull, count, sql } from 'drizzle-orm';
import type { NotificationItem } from '@abvigor/shared';
import { db, type Tx } from '../../database/db.js';
import { notifications } from '../../database/schema.js';

export async function notify(
  executor: typeof db | Tx,
  adminId: string,
  input: { title: string; body?: string; type?: string },
): Promise<void> {
  await executor.insert(notifications).values({
    adminId,
    title: input.title.slice(0, 160),
    body: input.body ?? null,
    type: input.type ?? 'info',
  });
}

export const notificationService = {
  async list(adminId: string, limit = 20) {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.adminId, adminId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);
    const [{ unread }] = await db
      .select({ unread: count() })
      .from(notifications)
      .where(and(eq(notifications.adminId, adminId), isNull(notifications.readAt)));
    const items: NotificationItem[] = rows.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      type: n.type,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
    return { items, unreadCount: Number(unread) };
  },

  async markRead(adminId: string, notificationId: string): Promise<boolean> {
    const res = await db
      .update(notifications)
      .set({ readAt: sql`now()` })
      .where(
        and(eq(notifications.id, notificationId), eq(notifications.adminId, adminId), isNull(notifications.readAt)),
      )
      .returning({ id: notifications.id });
    return res.length > 0;
  },

  async markAllRead(adminId: string): Promise<void> {
    await db
      .update(notifications)
      .set({ readAt: sql`now()` })
      .where(and(eq(notifications.adminId, adminId), isNull(notifications.readAt)));
  },
};
