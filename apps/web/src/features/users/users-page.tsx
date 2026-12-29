import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2, UserCheck, UserPlus, UserX } from 'lucide-react';
import { toast } from 'sonner';
import type { AdminListItem } from '@abvigor/shared';
import { PageHeader } from '../../components/common/page-header';
import { SearchInput } from '../../components/common/search-input';
import { FilterDropdown } from '../../components/common/filter-dropdown';
import { DataTable, type Column, type Sort } from '../../components/common/data-table';
import { Pagination } from '../../components/common/pagination';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { PermissionGuard } from '../../components/common/permission-guard';
import { StatusBadge } from '../../components/common/status-badge';
import { UserAvatar } from '../../components/common/user-avatar';
import { DeleteConfirmation } from '../../components/common/confirm-dialog';
import { Card } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { usePageSize } from '../../hooks/use-page-size';
import { ApiError } from '../../lib/api';
import { formatDate, formatRelative } from '../../lib/format';
import { rolesService, type RoleListItem } from '../../services/roles.service';
import { USERS_QUERY_KEY, usersService, type UserListParams } from '../../services/users.service';
import { UserFormDialog } from './user-form-dialog';

export function UsersPage() {
  const { admin, can } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [status, setStatus] = useState<'' | 'active' | 'inactive'>('');
  const [roleId, setRoleId] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminListItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<AdminListItem | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  // Deep link from the dashboard quick action: /users?new=1 opens the create dialog.
  useEffect(() => {
    if (params.get('new') === '1' && can('users.create')) {
      setEditing(null);
      setFormOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams, can]);

  const [pageSize, setPageSize] = usePageSize();
  const [sort, setSort] = useState<Sort | null>(null);
  useEffect(() => setPage(1), [debouncedSearch, status, roleId, pageSize, sort]);

  const roleOptions = useQuery({
    queryKey: ['roles', 'filter-options'],
    queryFn: async () => (await rolesService.list({ page: 1, pageSize: 100 })).data as RoleListItem[],
  });

  const listParams: UserListParams = {
    page,
    pageSize,
    search: debouncedSearch,
    status,
    roleId,
    sortBy: sort?.by ?? 'createdAt',
    sortDir: sort?.dir ?? 'desc',
  };
  const users = useQuery({
    queryKey: [...USERS_QUERY_KEY, listParams],
    queryFn: () => usersService.list(listParams),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: string) => usersService.remove(id),
    onSuccess: () => {
      toast.success('User deleted');
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    },
    onError: (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Could not delete the user'),
  });

  const toggleStatus = useMutation({
    mutationFn: (u: AdminListItem) =>
      usersService.update(u.id, { status: u.status === 'active' ? 'inactive' : 'active' }),
    onSuccess: (_res, u) => {
      toast.success(u.status === 'active' ? `${u.fullName} deactivated` : `${u.fullName} activated`);
      void queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    },
    onError: (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Could not change the status'),
  });

  const rowActions = (u: AdminListItem) => {
    const isSelf = u.id === admin?.id;
    const active = u.status === 'active';
    return (
      <div className="flex flex-wrap justify-end gap-1">
        <PermissionGuard allOf={['users.edit']}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={active ? `Deactivate ${u.fullName}` : `Activate ${u.fullName}`}
            title={isSelf ? 'You cannot deactivate your own account' : active ? 'Deactivate' : 'Activate'}
            disabled={isSelf || toggleStatus.isPending}
            onClick={(e) => {
              e.stopPropagation();
              toggleStatus.mutate(u);
            }}
          >
            {active ? (
              <UserX aria-hidden="true" className="text-amber-600 dark:text-amber-400" />
            ) : (
              <UserCheck aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" />
            )}
          </Button>
        </PermissionGuard>
        <PermissionGuard allOf={['users.edit']}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${u.fullName}`}
            onClick={(e) => {
              e.stopPropagation();
              setEditing(u);
              setFormOpen(true);
            }}
          >
            <Pencil aria-hidden="true" />
          </Button>
        </PermissionGuard>
        <PermissionGuard allOf={['users.delete']}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${u.fullName}`}
            disabled={isSelf}
            title={isSelf ? 'You cannot delete your own account' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              setDeleting(u);
            }}
          >
            <Trash2 aria-hidden="true" className="text-destructive" />
          </Button>
        </PermissionGuard>
      </div>
    );
  };

  const columns: Column<AdminListItem>[] = [
    {
      key: 'fullName',
      sort: true,
      header: 'Admin',
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={u.fullName} src={u.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">
              {u.fullName}
              {u.id === admin?.id ? (
                <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'roles',
      sort: true,
      header: 'Roles',
      hideBelow: 'md',
      cell: (u) =>
        u.roles.length ? (
          <div className="flex flex-wrap gap-1">
            {u.roles.map((r) => (
              <Badge key={r.id} tone={r.slug === 'super-admin' ? 'primary' : 'neutral'}>
                {r.name}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-muted-foreground">No roles</span>
        ),
    },
    { key: 'status', sort: true, header: 'Status', cell: (u) => <StatusBadge status={u.status} /> },
    {
      key: 'lastLoginAt',
      sort: true,
      header: 'Last login',
      hideBelow: 'lg',
      className: 'whitespace-nowrap text-muted-foreground',
      cell: (u) => formatRelative(u.lastLoginAt),
    },
    {
      key: 'createdAt',
      sort: true,
      header: 'Created',
      hideBelow: 'lg',
      className: 'whitespace-nowrap text-muted-foreground',
      cell: (u) => formatDate(u.createdAt),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (u) => rowActions(u),
    },
  ];

  const total = users.data?.meta?.total ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="User Management"
        description="Admin accounts that can sign in to this panel, with their roles and status."
        actions={
          <PermissionGuard allOf={['users.create']}>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <UserPlus aria-hidden="true" /> Add admin user
            </Button>
          </PermissionGuard>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name or email" label="Search users" />
          <div className="flex flex-wrap items-center gap-2">
            <FilterDropdown
              label="Status"
              value={status}
              onChange={(v) => setStatus(v as typeof status)}
              options={[
                { label: 'All statuses', value: '' },
                { label: 'Active', value: 'active' },
                { label: 'Inactive', value: 'inactive' },
              ]}
            />
            <FilterDropdown
              label="Role"
              value={roleId}
              onChange={setRoleId}
              options={[
                { label: 'All roles', value: '' },
                ...(roleOptions.data ?? []).map((r) => ({ label: r.name, value: r.id })),
              ]}
            />
          </div>
        </div>

        {users.isError ? (
          <ErrorState message={users.error.message} onRetry={() => users.refetch()} />
        ) : (
          <>
            <div className="hidden md:block">
              <DataTable<AdminListItem>
                caption="Admin users"
                rows={users.data?.data ?? []}
                isLoading={users.isPending}
                rowKey={(u) => u.id}
                columns={columns}
                sort={sort}
                onSort={setSort}
                emptyState={
                  <EmptyState
                    title={debouncedSearch || status || roleId ? 'No users match these filters' : 'No admin users yet'}
                    description={
                      debouncedSearch || status || roleId ? 'Try a different search or clear the filters.' : undefined
                    }
                  />
                }
              />
            </div>
            <div className="space-y-3 p-4 md:hidden">
              {users.isPending ? (
                <LoadingSkeleton rows={3} />
              ) : (users.data?.data ?? []).length === 0 ? (
                <EmptyState
                  title={debouncedSearch || status || roleId ? 'No users match these filters' : 'No admin users yet'}
                />
              ) : (
                (users.data?.data ?? []).map((u) => (
                  <div key={u.id} className="rounded-2xl border border-border bg-card p-4 shadow-panel">
                    <div className="flex items-start gap-3">
                      <UserAvatar name={u.fullName} src={u.avatarUrl} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-foreground">
                          {u.fullName}
                          {u.id === admin?.id ? (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      </div>
                      <StatusBadge status={u.status} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {u.roles.length ? (
                        u.roles.map((r) => (
                          <Badge key={r.id} tone={r.slug === 'super-admin' ? 'primary' : 'neutral'}>
                            {r.name}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">No roles</span>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="text-xs text-muted-foreground">Last login {formatRelative(u.lastLoginAt)}</span>
                      {rowActions(u)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
        {users.data?.meta ? (
          <Pagination meta={{ ...users.data.meta, total }} onPageChange={setPage} onPageSizeChange={setPageSize} />
        ) : null}
      </Card>

      {formOpen ? (
        <UserFormDialog
          open={formOpen}
          onOpenChange={(o) => {
            setFormOpen(o);
            if (!o) setEditing(null);
          }}
          user={editing}
          currentAdminId={admin?.id ?? ''}
          canAssignRoles={can('users.edit')}
        />
      ) : null}

      <DeleteConfirmation
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        entityLabel="User"
        entityName={deleting?.fullName ?? ''}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}
