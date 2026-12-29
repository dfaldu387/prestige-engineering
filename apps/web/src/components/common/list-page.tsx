import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import type { PaginationMeta } from '@abvigor/shared';
import { usePageSize } from '../../hooks/use-page-size';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { api } from '../../lib/api';
import type { RegisterKey } from '../../lib/excel/registers';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DataTable, type Column, type Sort } from './data-table';
import { FilterDropdown, type FilterOption } from './filter-dropdown';
import { PageHeader } from './page-header';
import { Pagination } from './pagination';
import { SearchInput } from './search-input';
import { EmptyState, ErrorState } from './state-views';

export interface ListFilter {
  name: string;
  label: string;
  options: FilterOption[];
}

export const ACTIVE_FILTER: ListFilter = {
  name: 'includeInactive',
  label: 'Status',
  options: [
    { value: '', label: 'Active only' },
    { value: 'true', label: 'Active and inactive' },
  ],
};

export function StatePill({ badge: [tone, label] }: { badge: [Parameters<typeof Badge>[0]['tone'], string] }) {
  return <Badge tone={tone}>{label}</Badge>;
}

/** Two lines in a table cell: what it is, and the detail under it. */
export function Stacked({ top, sub }: { top: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="font-medium text-foreground">{top}</div>
      {sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

/** Register page: title, search, filters, table and pages. Search, filters and sorting live in the address, so links can set them. */
export function ListPage<T extends { id: string }>({
  title,
  description,
  path,
  query,
  columns,
  filters = [],
  actions,
  searchPlaceholder,
  empty,
  register,
  onRowClick,
  children,
}: {
  title: string;
  description?: string;
  path: string;
  query?: Record<string, string>;
  columns: Column<T>[];
  filters?: ListFilter[];
  actions?: ReactNode;
  searchPlaceholder: string;
  empty: { title: string; description?: string; action?: ReactNode };
  /** Adds a button that downloads what the list shows, all pages of it, as Excel. */
  register?: RegisterKey;
  onRowClick?: (row: T) => void;
  children?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('search') ?? '';
  const [term, setTerm] = useState(urlSearch);
  const search = useDebouncedValue(term.trim());
  const page = Number(params.get('page') ?? 1) || 1;
  const [pageSize, setPageSize] = usePageSize();
  const sortBy = params.get('sort') ?? '';
  const sort: Sort | null = sortBy ? { by: sortBy, dir: params.get('dir') === 'desc' ? 'desc' : 'asc' } : null;
  const set = (name: string, value: string) => change({ [name]: value });
  const change = (values: Record<string, string>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [name, value] of Object.entries(values)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        if (!('page' in values)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  // The search box in the header changes the address of a page that is already open.
  useEffect(() => setTerm(urlSearch), [urlSearch]);
  useEffect(() => {
    if (search === term.trim() && search !== urlSearch) set('search', search);
    // Only the settled search text may write to the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const shown = {
    ...query,
    ...Object.fromEntries(filters.map((f) => [f.name, params.get(f.name) ?? ''])),
    search: urlSearch,
    ...(sort ? { sortBy: sort.by, sortDir: sort.dir } : {}),
  };
  const request = { ...shown, page, pageSize };
  const list = useQuery({
    queryKey: ['list', path, request],
    queryFn: () => api.get<T[]>(path, request),
    placeholderData: keepPreviousData,
  });
  const excel = useMutation({
    mutationFn: async (key: RegisterKey) => (await import('../../lib/excel/registers')).exportRegister(key, shown),
    onError: (err) => toast.error(err.message),
  });
  const filtered = Boolean(urlSearch) || filters.some((f) => params.get(f.name));

  return (
    <div className="space-y-3">
      <PageHeader title={title} description={description} actions={actions} />
      {children}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5 print:hidden">
          <SearchInput value={term} onChange={setTerm} placeholder={searchPlaceholder} label={searchPlaceholder} />
          {filters.map((f) => (
            <FilterDropdown
              key={f.name}
              label={f.label}
              value={params.get(f.name) ?? ''}
              onChange={(v) => set(f.name, v)}
              options={f.options}
            />
          ))}
          {register && list.data?.data.length ? (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              loading={excel.isPending}
              onClick={() => excel.mutate(register)}
            >
              <FileSpreadsheet aria-hidden="true" /> Download list
            </Button>
          ) : null}
        </div>
        {list.isError ? (
          <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        ) : (
          <DataTable
            caption={title}
            columns={columns}
            rows={list.data?.data ?? []}
            rowKey={(r) => r.id}
            isLoading={list.isPending}
            onRowClick={onRowClick}
            sort={sort}
            onSort={(s) => change({ sort: s?.by ?? '', dir: s?.dir === 'desc' ? 'desc' : '' })}
            emptyState={
              filtered ? (
                <EmptyState title="Nothing matches" description="Try another search or clear the filters." />
              ) : (
                <EmptyState {...empty} />
              )
            }
          />
        )}
        <Pagination
          meta={list.data?.meta as PaginationMeta | undefined}
          onPageChange={(p) => set('page', String(p))}
          onPageSizeChange={(size) => {
            setPageSize(size);
            set('page', '');
          }}
        />
      </Card>
    </div>
  );
}
