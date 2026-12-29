import { expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type Column } from '../components/common/data-table';
import { Pagination } from '../components/common/pagination';

type Row = { id: string; qty: number | null };
const ROWS: Row[] = [
  { id: 'JC-10', qty: 5 },
  { id: 'JC-9', qty: null },
  { id: 'JC-1', qty: 40 },
];
const COLUMNS: Column<Row>[] = [
  { key: 'id', header: 'Job', sort: (r) => r.id, cell: (r) => r.id },
  { key: 'qty', header: 'Qty', sort: (r) => r.qty, cell: (r) => r.qty ?? '—' },
  { key: 'files', header: 'Files', cell: () => '' },
];
const order = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]!.textContent);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

it('sorts its own rows up, down and back, blanks last', async () => {
  render(<DataTable caption="Jobs" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
  expect(screen.queryByRole('button', { name: 'Files' })).toBeNull();
  await click('Job');
  expect(order()).toEqual(['JC-1', 'JC-9', 'JC-10']);
  await click('Qty');
  expect(order()).toEqual(['JC-10', 'JC-1', 'JC-9']);
  await click('Qty');
  expect(order()).toEqual(['JC-1', 'JC-10', 'JC-9']);
  expect(screen.getByRole('columnheader', { name: 'Qty' })).toHaveAttribute('aria-sort', 'descending');
  await click('Qty');
  expect(order()).toEqual(['JC-10', 'JC-9', 'JC-1']);
});

it('leaves the order to the page when the page sorts', async () => {
  const onSort = vi.fn();
  render(<DataTable caption="Jobs" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} sort={null} onSort={onSort} />);
  await click('Job');
  expect(onSort).toHaveBeenCalledWith({ by: 'id', dir: 'asc' });
  expect(order()).toEqual(['JC-10', 'JC-9', 'JC-1']);
});

it('offers the number of rows per page', async () => {
  const onSize = vi.fn();
  render(
    <Pagination
      meta={{ page: 1, pageSize: 20, total: 46, totalPages: 3 }}
      onPageChange={() => {}}
      onPageSizeChange={onSize}
    />,
  );
  await userEvent.selectOptions(screen.getByLabelText('Rows per page'), '50');
  expect(onSize).toHaveBeenCalledWith(50);
});
