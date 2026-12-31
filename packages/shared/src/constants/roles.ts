import type { PermissionKey } from './permissions.js';
import { PERMISSION_KEYS } from './permissions.js';

/** Slug of the role that has unrestricted access and cannot be removed. */
export const SUPER_ADMIN_ROLE_SLUG = 'super-admin';

export interface DefaultRoleDefinition {
  slug: string;
  name: string;
  description: string;
  /** Super Admin is locked: its permission set cannot be edited. */
  locked: boolean;
  permissions: readonly PermissionKey[] | 'ALL';
}

const see = (...modules: string[]): PermissionKey[] => modules.map((m) => `${m}.view`);
const work = (...modules: string[]): PermissionKey[] => modules.flatMap((m) => [`${m}.view`, `${m}.edit`]);
const full = (...modules: string[]): PermissionKey[] => modules.flatMap((m) => [...work(m), `${m}.delete`]);
const PROFILE_SELF_SERVICE: PermissionKey[] = ['profile.view', 'profile.edit'];

export const DEFAULT_ROLES: readonly DefaultRoleDefinition[] = [
  {
    slug: SUPER_ADMIN_ROLE_SLUG,
    name: 'Super Admin',
    description: 'Unrestricted access to every module. Always keeps at least one active holder.',
    locked: true,
    permissions: 'ALL',
  },
  {
    slug: 'admin',
    name: 'Admin',
    description: 'Runs the whole ERP and manages users and roles, without full system ownership.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...full('orders', 'purchases', 'jobs', 'quality', 'jobwork', 'dispatch', 'masters', 'people', 'production'),
      'users.view',
      'users.create',
      'users.edit',
      'users.delete',
      'roles.view',
      'roles.create',
      'roles.edit',
      'permissions.view',
      'permissions.assign',
      'settings.view',
      'settings.edit',
      ...PROFILE_SELF_SERVICE,
    ],
  },
  {
    slug: 'manager',
    name: 'Manager',
    description: 'Runs orders, production, quality and dispatch, and sees who has access.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...full('orders', 'purchases', 'jobs', 'quality', 'jobwork', 'dispatch', 'production'),
      ...work('masters', 'people'),
      'users.view',
      'users.edit',
      'roles.view',
      'settings.view',
      ...PROFILE_SELF_SERVICE,
    ],
  },
  {
    slug: 'quality',
    name: 'Quality Inspector',
    description: 'Records inspection reports and looks after parts, specifications and instruments.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...work('quality', 'masters'),
      ...see('orders', 'jobs', 'jobwork', 'dispatch', 'production'),
      ...PROFILE_SELF_SERVICE,
    ],
  },
  {
    slug: 'production',
    name: 'Production & Store',
    description: 'Raises job cards, sends jobwork out and records dispatches.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...work('jobs', 'jobwork', 'dispatch', 'production'),
      ...see('orders', 'quality', 'masters'),
      ...PROFILE_SELF_SERVICE,
    ],
  },
  {
    slug: 'office',
    name: 'Office & Sales',
    description: 'Enters buyer orders and follows them through to dispatch.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...work('orders', 'purchases', 'dispatch', 'masters'),
      ...see('jobs', 'quality', 'jobwork', 'production'),
      ...PROFILE_SELF_SERVICE,
    ],
  },
  {
    slug: 'hr',
    name: 'HR',
    description: 'Keeps the employee list and daily attendance.',
    locked: false,
    permissions: [...work('people'), ...PROFILE_SELF_SERVICE],
  },
  {
    slug: 'viewer',
    name: 'Viewer',
    description: 'Read-only access to production and quality.',
    locked: false,
    permissions: [
      'dashboard.view',
      ...see('orders', 'jobs', 'quality', 'jobwork', 'dispatch', 'masters', 'production'),
      ...PROFILE_SELF_SERVICE,
    ],
  },
];

/** Resolve the permission keys a default role should hold. */
export function resolveDefaultRolePermissions(role: DefaultRoleDefinition): readonly PermissionKey[] {
  return role.permissions === 'ALL' ? (PERMISSION_KEYS as PermissionKey[]) : role.permissions;
}
