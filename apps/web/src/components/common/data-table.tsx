import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { compareValues } from '@abvigor/shared';
import { cn } from '../../lib/utils';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
  hideBelow?: 'md' | 'lg';
  /**
   * Lets people sort by this column. Give the value to compare when all rows are on the page; `true` will do for
   * lists that come a page at a time, which the server sorts by the column's key.
   */
  sort?: true | ((row: T) => string | number | null);
}

export interface Sort {
  by: string;
  dir: 'asc' | 'desc';
}
/** Up, then down, then back to the list's own order. */
const nextSort = (now: Sort | null, by: string): Sort | null =>
  now?.by !== by ? { by, dir: 'asc' } : now.dir === 'asc' ? { by, dir: 'desc' } : null;

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  isLoading?: boolean;
  emptyState?: ReactNode;
  onRowClick?: (row: T) => void;
  /** With `onSort` the rows arrive already sorted; without it the table sorts the rows it has. */
  sort?: Sort | null;
  onSort?: (sort: Sort | null) => void;
}

function SortIcon({ dir }: { dir: Sort['dir'] | null }) {
  const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ChevronsUpDown;
  return <Icon className={cn('size-3 shrink-0', dir ? 'text-primary' : 'opacity-50')} aria-hidden="true" />;
}

/** Semantic table with sticky header, responsive column hiding and an accessible caption. */
export function DataTable<T>({
  columns,
  rows: given,
  rowKey,
  caption,
  isLoading,
  emptyState,
  onRowClick,
  sort,
  onSort,
}: DataTableProps<T>) {
  const [own, setOwn] = useState<Sort | null>(null);
  const active = onSort ? (sort ?? null) : own;
  const change = onSort ?? setOwn;
  const value = onSort ? undefined : columns.find((c) => c.key === active?.by)?.sort;
  const rows =
    active && typeof value === 'function'
      ? [...given].sort((a, b) => compareValues(value(a), value(b), active.dir))
      : given;
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border bg-muted/70 text-xs text-muted-foreground">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={active?.by === c.key ? (active.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                className={cn(
                  'whitespace-nowrap px-3 py-2 font-semibold',
                  c.className,
                  c.hideBelow === 'md' && 'hidden md:table-cell',
                  c.hideBelow === 'lg' && 'hidden lg:table-cell',
                )}
              >
                {(onSort ? c.sort : typeof c.sort === 'function') ? (
                  <>
                    <button
                      type="button"
                      data-sort
                      onClick={() => change(nextSort(active, c.key))}
                      className="-mx-1 inline-flex items-center gap-1 rounded px-1 font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {c.header}
                      <SortIcon dir={active?.by === c.key ? active.dir : null} />
                    </button>
                    {/* Browsers leave buttons out of the headings they repeat on each printed page. */}
                    <span className="hidden print:inline" aria-hidden="true">
                      {c.header}
                    </span>
                  </>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {isLoading ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                <div className="space-y-3 p-5" role="status" aria-label="Loading">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-10 w-full animate-pulse rounded-md bg-muted" />
                  ))}
                </div>
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>{emptyState}</td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                className={cn('transition-colors hover:bg-muted/40', onRowClick && 'cursor-pointer')}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      'px-3 py-2 align-middle text-foreground',
                      c.className,
                      c.hideBelow === 'md' && 'hidden md:table-cell',
                      c.hideBelow === 'lg' && 'hidden lg:table-cell',
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
