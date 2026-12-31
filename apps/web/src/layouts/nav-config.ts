import {
  Building2,
  CalendarCheck,
  Cog,
  Factory,
  Gauge,
  FileText,
  ReceiptText,
  ShoppingCart,
  KeyRound,
  LayoutDashboard,
  Layers,
  PackageCheck,
  PackageSearch,
  Ruler,
  Scissors,
  Settings,
  Settings2,
  ShieldCheck,
  Spline,
  Truck,
  Users,
  UsersRound,
  Warehouse,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Destination for leaf items. Group items open their children instead. */
  to?: string;
  /** Permissions required to see the item. Empty = visible to any signed-in admin. */
  permissions: string[];
  children?: NavItem[];
  /** Keep the group expanded on first load. */
  startOpen?: boolean;
}

/**
 * Single source of truth for navigation: AB Vigor's modules under their own names and in their own order,
 * then administration. Items the user cannot access are removed, not just disabled.
 */
export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', title: 'Overview', icon: LayoutDashboard, to: '/dashboard', permissions: ['dashboard.view'] },
  { id: 'buyers', title: 'Buyer master', icon: Building2, to: '/masters/buyers', permissions: ['masters.view'] },
  { id: 'orders', title: 'Buyer purchase orders', icon: FileText, to: '/orders', permissions: ['orders.view'] },
  { id: 'jobwork', title: 'Jobwork', icon: Truck, to: '/jobwork', permissions: ['jobwork.view'] },
  {
    id: 'processors',
    title: 'Processor master',
    icon: Factory,
    to: '/masters/processors',
    permissions: ['masters.view'],
  },
  {
    id: 'suppliers',
    title: 'Supplier master',
    icon: Warehouse,
    to: '/masters/suppliers',
    permissions: ['masters.view'],
  },
  {
    id: 'supplier-orders',
    title: 'Supplier purchase orders',
    icon: ShoppingCart,
    to: '/supplier-orders',
    permissions: ['purchases.view'],
  },
  {
    id: 'purchase-bills',
    title: 'Purchase bills',
    icon: ReceiptText,
    to: '/purchase-bills',
    permissions: ['purchases.view'],
  },
  {
    id: 'receiving',
    title: 'Receiving QC',
    icon: PackageSearch,
    to: '/quality/receiving',
    permissions: ['quality.view'],
  },
  { id: 'cutting', title: 'Cutting QC', icon: Scissors, to: '/quality/cutting', permissions: ['quality.view'] },
  { id: 'setup', title: 'Setup QC · F QC 02', icon: Settings2, to: '/quality/setup', permissions: ['quality.view'] },
  { id: 'pipe', title: 'Pipe Setup QC · F QC 12', icon: Spline, to: '/quality/pipe', permissions: ['quality.view'] },
  {
    id: 'finalqc',
    title: 'Final QC · F QC 03',
    icon: PackageCheck,
    to: '/quality/finalqc',
    permissions: ['quality.view'],
  },
  { id: 'parts', title: 'Part master', icon: Layers, to: '/masters/parts', permissions: ['masters.view'] },
  { id: 'processes', title: 'Process master', icon: Workflow, to: '/masters/processes', permissions: ['masters.view'] },
  { id: 'machines', title: 'Machine master', icon: Cog, to: '/masters/machines', permissions: ['masters.view'] },
  {
    id: 'instruments',
    title: 'Instrument master',
    icon: Ruler,
    to: '/masters/instruments',
    permissions: ['masters.view'],
  },
  { id: 'employees', title: 'Employee master', icon: UsersRound, to: '/employees', permissions: ['people.view'] },
  { id: 'attendance', title: 'Attendance', icon: CalendarCheck, to: '/attendance', permissions: ['people.view'] },
  {
    id: 'production',
    title: 'Production report',
    icon: Gauge,
    to: '/production',
    permissions: ['production.view'],
  },
  { id: 'users', title: 'User Management', icon: Users, to: '/users', permissions: ['users.view'] },
  {
    id: 'access',
    title: 'Role & Permissions',
    icon: ShieldCheck,
    permissions: [],
    children: [
      { id: 'roles', title: 'Roles', icon: ShieldCheck, to: '/roles', permissions: ['roles.view'] },
      {
        id: 'permissions',
        title: 'Permissions',
        icon: KeyRound,
        to: '/permissions',
        permissions: ['permissions.view'],
      },
    ],
  },
  { id: 'settings', title: 'Settings', icon: Settings, to: '/settings', permissions: ['settings.view'] },
];

export function visibleNav(items: NavItem[], can: (...p: string[]) => boolean): NavItem[] {
  return items
    .map((item) => {
      if (item.children) {
        const children = visibleNav(item.children, can);
        if (children.length === 0) return null;
        return { ...item, children };
      }
      return item.permissions.length === 0 || can(...item.permissions) ? item : null;
    })
    .filter((x): x is NavItem => x !== null);
}
