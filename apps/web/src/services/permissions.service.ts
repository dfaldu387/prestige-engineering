import { HIDDEN_MODULES, type PermissionItem } from '@abvigor/shared';
import { api } from '../lib/api';

export interface PermissionGroup {
  module: string;
  category: string;
  permissions: PermissionItem[];
}

export const permissionsService = {
  grouped: async () => {
    const res = await api.get<PermissionGroup[]>('/permissions/grouped');
    const inUse = (g: PermissionGroup) => !g.permissions.some((p) => HIDDEN_MODULES.includes(p.key.split('.')[0]!));
    return { ...res, data: res.data.filter(inUse) };
  },
  flat: () => api.get<PermissionItem[]>('/permissions'),
};
