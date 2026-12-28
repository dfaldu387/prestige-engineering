import type { AdminListItem, PaginationMeta, UserCreateInput, UserUpdateInput } from '@abvigor/shared';
import { api } from '../lib/api';

export interface UserListParams {
  page: number;
  pageSize: number;
  search?: string;
  status?: 'active' | 'inactive' | '';
  roleId?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export const USERS_QUERY_KEY = ['users'] as const;

export const usersService = {
  list: (params: UserListParams) =>
    api.get<AdminListItem[]>('/users', params) as Promise<{ data: AdminListItem[]; meta: PaginationMeta }>,
  get: (id: string) => api.get<AdminListItem>(`/users/${id}`),
  create: (input: UserCreateInput) => api.post<AdminListItem>('/users', input),
  update: (id: string, input: UserUpdateInput) => api.patch<AdminListItem>(`/users/${id}`, input),
  remove: (id: string) => api.delete<{ deleted: true }>(`/users/${id}`),
};
