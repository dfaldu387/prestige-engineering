import type { NotificationItem } from '@abvigor/shared';
import { api } from '../lib/api';

export const notificationsService = {
  list: () => api.get<{ items: NotificationItem[]; unreadCount: number }>('/notifications'),
  markRead: (id: string) => api.post<{ ok: true }>(`/notifications/${id}/read`),
  markAllRead: () => api.post<{ ok: true }>('/notifications/read-all'),
};
