import { describe, expect, it } from 'vitest';
import { buildCrumbs } from '../layouts/breadcrumbs';
import { NAV_ITEMS, visibleNav } from '../layouts/nav-config';

describe('breadcrumbs', () => {
  it('builds the trail for a top-level page', () => {
    expect(buildCrumbs('/users')).toEqual([{ label: 'User Management', to: undefined }]);
  });

  it('nests roles under Role & Permissions and hides the link on the current page', () => {
    expect(buildCrumbs('/roles')).toEqual([{ label: 'Role & Permissions' }, { label: 'Roles', to: undefined }]);
    expect(buildCrumbs('/roles/9f1c2d3e-0000-4000-8000-000000000000')).toEqual([
      { label: 'Role & Permissions' },
      { label: 'Roles', to: '/roles' },
      { label: 'Details', to: undefined },
    ]);
  });

  it('falls back to the dashboard for the root path', () => {
    expect(buildCrumbs('/')).toEqual([{ label: 'Overview', to: '/dashboard' }]);
    expect(buildCrumbs('/quality/setup')).toEqual([{ label: 'Setup QC', to: undefined }]);
  });
});

describe('navigation visibility', () => {
  const everything = () => true;
  const nothing = () => false;

  it('has each of AB Vigor’s modules once, then the buyer master, supplier master, purchase papers and production report they asked for, and no others', () => {
    const titles = NAV_ITEMS.filter((i) => !['users', 'access', 'settings'].includes(i.id)).map((i) => i.title);
    expect(titles).toEqual([
      'Overview',
      'Buyer master',
      'Buyer purchase orders',
      'Jobwork',
      'Processor master',
      'Supplier master',
      'Supplier purchase orders',
      'Purchase bills',
      'Receiving QC',
      'Cutting QC',
      'Setup QC · F QC 02',
      'Pipe Setup QC · F QC 12',
      'Final QC · F QC 03',
      'Part master',
      'Process master',
      'Machine master',
      'Instrument master',
      'Employee master',
      'Attendance',
      'Production report',
    ]);
  });

  it('shows every item to a Super Admin', () => {
    const flatten = (items: typeof NAV_ITEMS): string[] =>
      items.flatMap((i) => [i.id, ...(i.children ? flatten(i.children) : [])]);
    expect(flatten(visibleNav(NAV_ITEMS, everything))).toEqual(flatten(NAV_ITEMS));
  });

  it('removes items the admin cannot access, and prunes groups with no visible children', () => {
    const can = (...p: string[]) => p.every((x) => x === 'users.view' || x === 'dashboard.view');
    const ids = visibleNav(NAV_ITEMS, can).map((i) => i.id);
    expect(ids).toEqual(['dashboard', 'users']);
    expect(ids).not.toContain('access');
    expect(ids).not.toContain('settings');
  });

  it('keeps a group when one of its children is visible', () => {
    const can = (...p: string[]) => p.includes('roles.view') && p.length === 1;
    const access = visibleNav(NAV_ITEMS, can).find((i) => i.id === 'access');
    expect(access?.children?.map((c) => c.id)).toEqual(['roles']);
  });

  it('an admin with no permissions sees an empty menu', () => {
    expect(visibleNav(NAV_ITEMS, nothing)).toEqual([]);
  });
});
