/**
 * Canonical permission catalogue. Permission keys follow the `module.action`
 * convention. Adding a new module only requires appending entries here and
 * (for a migration) inserting the matching rows in the `permissions` table.
 */
export const PERMISSION_MODULES = [
  'dashboard',
  'orders',
  'purchases',
  'jobs',
  'quality',
  'jobwork',
  'dispatch',
  'masters',
  'people',
  'production',
  'users',
  'roles',
  'permissions',
  'profile',
  'settings',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'assign'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export interface PermissionDefinition {
  key: string;
  module: PermissionModule;
  action: PermissionAction;
  category: string;
  label: string;
  description: string;
}

export const PERMISSION_CATEGORIES: Record<PermissionModule, string> = {
  dashboard: 'Dashboard',
  orders: 'Buyer Orders',
  purchases: 'Supplier Orders & Bills',
  jobs: 'Job Cards',
  quality: 'Quality Inspection',
  jobwork: 'Jobwork',
  dispatch: 'Dispatch',
  masters: 'Masters',
  people: 'Employees & Attendance',
  production: 'Production Report',
  users: 'User Management',
  roles: 'Role Management',
  permissions: 'Permission Management',
  profile: 'Profile',
  settings: 'Settings',
};

/** ERP modules share the same three rights, so they are built from one list. */
const ERP_RIGHTS: Array<[module: PermissionModule, view: string, edit: string, remove: string]> = [
  ['orders', 'View buyer orders', 'Add and edit buyer orders', 'Cancel buyer orders'],
  [
    'purchases',
    'View supplier orders and purchase bills',
    'Add and edit supplier orders and purchase bills',
    'Delete supplier orders and purchase bills',
  ],
  ['jobs', 'View job cards and the job board', 'Raise and edit job cards', 'Cancel job cards'],
  ['quality', 'View inspection reports', 'Record and correct inspection reports', 'Delete inspection reports'],
  ['jobwork', 'View jobwork challans', 'Send out and receive jobwork', 'Delete jobwork challans and receipts'],
  ['dispatch', 'View dispatches', 'Record dispatches', 'Remove dispatches'],
  ['masters', 'View parts, parties, machines and instruments', 'Add and edit masters', 'Delete unused masters'],
  ['people', 'View employees and attendance', 'Edit employees and mark attendance', 'Delete unused employees'],
  ['production', 'View daily production reports', 'Add and edit production reports', 'Delete production reports'],
];
const ERP_PERMISSIONS: PermissionDefinition[] = ERP_RIGHTS.flatMap(([module, view, edit, remove]) =>
  (
    [
      ['view', 'View', view],
      ['edit', 'Edit', edit],
      ['delete', 'Delete', remove],
    ] as const
  ).map(([action, label, description]) => ({
    key: `${module}.${action}`,
    module,
    action,
    category: PERMISSION_CATEGORIES[module],
    label,
    description,
  })),
);

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: 'dashboard.view',
    module: 'dashboard',
    action: 'view',
    category: PERMISSION_CATEGORIES.dashboard,
    label: 'View',
    description: 'View the dashboard and its statistics',
  },
  ...ERP_PERMISSIONS,
  {
    key: 'users.view',
    module: 'users',
    action: 'view',
    category: PERMISSION_CATEGORIES.users,
    label: 'View',
    description: 'View admin users',
  },
  {
    key: 'users.create',
    module: 'users',
    action: 'create',
    category: PERMISSION_CATEGORIES.users,
    label: 'Create',
    description: 'Create admin users',
  },
  {
    key: 'users.edit',
    module: 'users',
    action: 'edit',
    category: PERMISSION_CATEGORIES.users,
    label: 'Edit',
    description: 'Edit admin users and their role assignments',
  },
  {
    key: 'users.delete',
    module: 'users',
    action: 'delete',
    category: PERMISSION_CATEGORIES.users,
    label: 'Delete',
    description: 'Delete admin users',
  },
  {
    key: 'roles.view',
    module: 'roles',
    action: 'view',
    category: PERMISSION_CATEGORIES.roles,
    label: 'View',
    description: 'View roles and their permissions',
  },
  {
    key: 'roles.create',
    module: 'roles',
    action: 'create',
    category: PERMISSION_CATEGORIES.roles,
    label: 'Create',
    description: 'Create roles',
  },
  {
    key: 'roles.edit',
    module: 'roles',
    action: 'edit',
    category: PERMISSION_CATEGORIES.roles,
    label: 'Edit',
    description: 'Edit roles',
  },
  {
    key: 'roles.delete',
    module: 'roles',
    action: 'delete',
    category: PERMISSION_CATEGORIES.roles,
    label: 'Delete',
    description: 'Delete roles',
  },
  {
    key: 'permissions.view',
    module: 'permissions',
    action: 'view',
    category: PERMISSION_CATEGORIES.permissions,
    label: 'View',
    description: 'View the permission catalogue',
  },
  {
    key: 'permissions.assign',
    module: 'permissions',
    action: 'assign',
    category: PERMISSION_CATEGORIES.permissions,
    label: 'Assign',
    description: 'Assign permissions to roles',
  },
  {
    key: 'profile.view',
    module: 'profile',
    action: 'view',
    category: PERMISSION_CATEGORIES.profile,
    label: 'View',
    description: 'View own profile and account activity',
  },
  {
    key: 'profile.edit',
    module: 'profile',
    action: 'edit',
    category: PERMISSION_CATEGORIES.profile,
    label: 'Edit',
    description: 'Edit own profile, avatar and password',
  },
  {
    key: 'settings.view',
    module: 'settings',
    action: 'view',
    category: PERMISSION_CATEGORIES.settings,
    label: 'View',
    description: 'View system settings',
  },
  {
    key: 'settings.edit',
    module: 'settings',
    action: 'edit',
    category: PERMISSION_CATEGORIES.settings,
    label: 'Edit',
    description: 'Edit system settings',
  },
];

export const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((p) => p.key);
export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];
