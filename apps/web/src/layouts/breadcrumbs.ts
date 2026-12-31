export interface Crumb {
  label: string;
  to?: string;
}

const LABELS: Record<string, string> = {
  dashboard: 'Overview',
  orders: 'Buyer purchase orders',
  'supplier-orders': 'Supplier purchase orders',
  'purchase-bills': 'Purchase bills',
  receiving: 'Receiving QC',
  cutting: 'Cutting QC',
  setup: 'Setup QC',
  pipe: 'Pipe Setup QC',
  finalqc: 'Final QC',
  new: 'New report',
  jobwork: 'Jobwork',
  attendance: 'Attendance',
  production: 'Production report',
  employees: 'Employee master',
  parts: 'Part master',
  buyers: 'Buyer master',
  processors: 'Processor master',
  suppliers: 'Supplier master',
  machines: 'Machine master',
  processes: 'Process master',
  instruments: 'Instrument master',
  users: 'User Management',
  roles: 'Roles',
  permissions: 'Permission Catalogue',
  profile: 'Profile',
  settings: 'Settings',
};

/** Parts of an address that are not a page. */
const GROUPS = new Set(['quality', 'masters']);

const SECTION_PARENTS: Record<string, Crumb> = {
  roles: { label: 'Role & Permissions' },
};

/** Builds breadcrumbs from the URL. Dynamic segments (ids) are shown as "Details". */
export function buildCrumbs(pathname: string): Crumb[] {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return [{ label: 'Overview', to: '/dashboard' }];

  const crumbs: Crumb[] = [];
  let path = '';
  segments.forEach((segment, index) => {
    path += `/${segment}`;
    if (GROUPS.has(segment)) return;
    const isLast = index === segments.length - 1;
    const parent = SECTION_PARENTS[segment];
    if (index === 0 && parent) crumbs.push(parent);
    const known = LABELS[segment];
    if (known) {
      crumbs.push({ label: known, to: isLast ? undefined : path });
    } else if (index > 0) {
      crumbs.push({ label: 'Details', to: isLast ? undefined : path });
    } else {
      crumbs.push({ label: segment.charAt(0).toUpperCase() + segment.slice(1), to: isLast ? undefined : path });
    }
  });
  return crumbs;
}
