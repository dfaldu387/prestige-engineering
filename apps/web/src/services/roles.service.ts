import type { PaginationMeta, RoleCreateInput, RoleDetail, RoleUpdateInput } from '@abvigor/shared';
import { api } from '../lib/api';

export interface RoleListItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  isLocked: boolean;
  permissionCount: number;
  adminCount: number;
}

export interface RoleListParams {
  page: number;
  pageSize: number;
  search?: string;
  isActive?: '' | 'true' | 'false';
}

export const rolesService = {
  list: (params: RoleListParams) =>
    api.get<RoleListItem[]>('/roles', params) as Promise<{ data: RoleListItem[]; meta: PaginationMeta }>,
  get: (id: string) => api.get<RoleDetail>(`/roles/${id}`),
  create: (input: RoleCreateInput) => api.post<RoleDetail>('/roles', input),
  update: (id: string, input: RoleUpdateInput) => api.patch<RoleDetail>(`/roles/${id}`, input),
  remove: (id: string) => api.delete<{ deleted: true }>(`/roles/${id}`),
  setPermissions: (id: string, permissionIds: string[]) =>
    api.put<{ role: RoleDetail; added: string[]; removed: string[] }>(`/roles/${id}/permissions`, { permissionIds }),
};
