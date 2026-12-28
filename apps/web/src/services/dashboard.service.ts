import type { ActivityItem, DashboardSummary, LoginHistoryItem, PaginationMeta } from '@abvigor/shared';
import { api } from '../lib/api';

export type DashboardRange = '7d' | '30d' | '90d';

export const dashboardService = {
  summary: (range: DashboardRange) => api.get<DashboardSummary>('/dashboard/summary', { range }),
  activity: (range: DashboardRange, page = 1, pageSize = 8) =>
    api.get<ActivityItem[]>('/dashboard/activity', { range, page, pageSize }) as Promise<{
      data: ActivityItem[];
      meta: PaginationMeta;
    }>,
  loginHistory: (range: DashboardRange, page = 1, pageSize = 8) =>
    api.get<LoginHistoryItem[]>('/dashboard/login-history', { range, page, pageSize }) as Promise<{
      data: LoginHistoryItem[];
      meta: PaginationMeta;
    }>,
};
