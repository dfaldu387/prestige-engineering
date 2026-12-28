import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PermissionMatrix } from '../components/common/permission-matrix';
import type { PermissionGroup } from '../services/permissions.service';

const perm = (id: string, key: string, module: string, action: string, category: string) => ({
  id,
  key,
  module,
  action,
  category,
  label: action,
  description: key,
});

const GROUPS: PermissionGroup[] = [
  {
    module: 'users',
    category: 'User Management',
    permissions: [
      perm('u1', 'users.view', 'users', 'view', 'User Management'),
      perm('u2', 'users.edit', 'users', 'edit', 'User Management'),
    ],
  },
  {
    module: 'dashboard',
    category: 'Dashboard',
    permissions: [perm('d1', 'dashboard.view', 'dashboard', 'view', 'Dashboard')],
  },
];

function Harness({
  initial,
  readOnly = false,
  onSpy,
}: {
  initial: string[];
  readOnly?: boolean;
  onSpy?: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState(new Set(initial));
  return (
    <PermissionMatrix
      groups={GROUPS}
      selected={selected}
      readOnly={readOnly}
      onChange={(next) => {
        setSelected(next);
        onSpy?.([...next].sort());
      }}
    />
  );
}

describe('PermissionMatrix', () => {
  it('renders actions as columns and marks non-applicable cells with an en dash', () => {
    render(<Harness initial={[]} />);
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(headers).toEqual(expect.arrayContaining(['View', 'Create', 'Edit', 'Delete', 'Assign']));
    const usersRow = screen.getByRole('rowheader', { name: /User Management/ }).closest('tr')!;
    expect(within(usersRow).getAllByLabelText('Not applicable')).toHaveLength(4);
  });

  it('a module row toggles all of its permissions at once', async () => {
    const user = userEvent.setup();
    const spy: string[][] = [];
    render(<Harness initial={[]} onSpy={(ids) => spy.push(ids)} />);
    await user.click(screen.getByRole('checkbox', { name: 'Select all User Management permissions' }));
    expect(spy.at(-1)).toEqual(['u1', 'u2']);
    await user.click(screen.getByRole('checkbox', { name: 'Select all User Management permissions' }));
    expect(spy.at(-1)).toEqual([]);
  });

  it('the header checkbox selects every permission in the catalogue', async () => {
    const user = userEvent.setup();
    const spy: string[][] = [];
    render(<Harness initial={[]} onSpy={(ids) => spy.push(ids)} />);
    await user.click(screen.getByRole('checkbox', { name: 'Select all permissions' }));
    expect(spy.at(-1)).toEqual(['d1', 'u1', 'u2']);
  });

  it('individual cells toggle a single permission', async () => {
    const user = userEvent.setup();
    const spy: string[][] = [];
    render(<Harness initial={['u1']} onSpy={(ids) => spy.push(ids)} />);
    await user.click(screen.getByRole('checkbox', { name: 'User Management: Edit' }));
    expect(spy.at(-1)).toEqual(['u1', 'u2']);
  });

  it('read-only mode disables every control', () => {
    render(<Harness initial={['u1']} readOnly />);
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled();
  });
});
