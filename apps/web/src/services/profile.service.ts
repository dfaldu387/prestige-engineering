import type {
  AdminProfile,
  ChangePasswordInput,
  LoginHistoryItem,
  PaginationMeta,
  ProfileUpdateInput,
  SessionItem,
} from '@abvigor/shared';
import { api } from '../lib/api';

export const profileService = {
  get: () => api.get<AdminProfile>('/profile'),
  update: (input: ProfileUpdateInput) => api.patch<AdminProfile>('/profile', input),
  changePassword: (input: ChangePasswordInput) => api.patch<{ message: string }>('/profile/password', input),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api.upload<AdminProfile>('/profile/avatar', form);
  },
  removeAvatar: () => api.delete<AdminProfile>('/profile/avatar'),
  sessions: () => api.get<SessionItem[]>('/profile/sessions'),
  revokeSession: (id: string) => api.delete<{ revoked: true }>(`/profile/sessions/${id}`),
  logoutOthers: () => api.post<{ revoked: number }>('/profile/sessions/logout-others'),
  loginHistory: (page: number, pageSize: number, sort: { by: string; dir: 'asc' | 'desc' } | null) =>
    api.get<LoginHistoryItem[]>('/profile/login-history', {
      page,
      pageSize,
      sortBy: sort?.by,
      sortDir: sort?.dir,
    }) as Promise<{
      data: LoginHistoryItem[];
      meta: PaginationMeta;
    }>,
  accountActivity: () =>
    api.get<{ createdAt: string; lastLoginAt: string | null; passwordChangedAt: string | null }>(
      '/profile/account-activity',
    ),
};
