import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, KeyRound, Lock, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '../../components/common/page-header';
import { SearchInput } from '../../components/common/search-input';
import { FilterDropdown } from '../../components/common/filter-dropdown';
import { Pagination } from '../../components/common/pagination';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { PermissionGuard } from '../../components/common/permission-guard';
import { DeleteConfirmation } from '../../components/common/confirm-dialog';
import { RoleStatusBadge } from '../../components/common/status-badge';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { useAuth } from '../../hooks/use-auth';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { usePageSize } from '../../hooks/use-page-size';
import { ApiError } from '../../lib/api';
import { TONE_CLASSES, roleTone } from '../../lib/tones';
import { cn } from '../../lib/utils';
import { rolesService, type RoleListItem } from '../../services/roles.service';
import { RoleFormDialog } from './role-form-dialog';

export const ROLES_QUERY_KEY = ['roles'] as const;

export function RolesPage() {
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [isActive, setIsActive] = useState<'' | 'true' | 'false'>('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RoleListItem | null>(null);
  const [deleting, setDeleting] = useState<RoleListItem | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  // Deep link from the dashboard quick action: /roles?new=1 opens the create dialog.
  useEffect(() => {
    if (params.get('new') === '1' && can('roles.create')) {
      setEditing(null);
      setFormOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams, can]);

  const [pageSize, setPageSize] = usePageSize();
  useEffect(() => setPage(1), [debouncedSearch, isActive, pageSize]);

  const listParams = { page, pageSize, search: debouncedSearch, isActive };
  const roles = useQuery({
    queryKey: [...ROLES_QUERY_KEY, 'list', listParams],
    queryFn: () => rolesService.list(listParams),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: string) => rolesService.remove(id),
    onSuccess: () => {
      toast.success('Role deleted');
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: ROLES_QUERY_KEY });
    },
    onError: (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Could not delete the role'),
  });

  const rows = roles.data?.data ?? [];
  const filtered = debouncedSearch !== '' || isActive !== '';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles"
        description="Group permissions into roles, then assign roles to admin users. Access is always checked by the server."
        actions={
          <PermissionGuard allOf={['roles.create']}>
            <Button
              variant="gradient"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus aria-hidden="true" /> Create role
            </Button>
          </PermissionGuard>
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 md:flex-row md:items-center md:justify-between">
        <SearchInput value={search} onChange={setSearch} placeholder="Search roles" label="Search roles" />
        <FilterDropdown
          label="Status"
          value={isActive}
          onChange={(v) => setIsActive(v as typeof isActive)}
          options={[
            { label: 'All statuses', value: '' },
            { label: 'Active', value: 'true' },
            { label: 'Inactive', value: 'false' },
          ]}
        />
      </div>

      {roles.isError ? (
        <ErrorState message={roles.error.message} onRetry={() => roles.refetch()} />
      ) : roles.isPending ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <LoadingSkeleton rows={3} />
          <LoadingSkeleton rows={3} />
          <LoadingSkeleton rows={3} />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          <EmptyState
            icon={ShieldCheck}
            title={filtered ? 'No roles match these filters' : 'No roles yet'}
            description={
              filtered
                ? 'Try another search or clear the status filter.'
                : 'Create a role to start grouping permissions.'
            }
          />
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r, i) => (
            <RoleCard
              key={r.id}
              role={r}
              index={i}
              onEdit={() => {
                setEditing(r);
                setFormOpen(true);
              }}
              onDelete={() => setDeleting(r)}
            />
          ))}
        </div>
      )}

      {roles.data?.meta ? (
        <Pagination meta={roles.data.meta} onPageChange={setPage} onPageSizeChange={setPageSize} />
      ) : null}

      {formOpen ? (
        <RoleFormDialog
          open={formOpen}
          onOpenChange={(o) => {
            setFormOpen(o);
            if (!o) setEditing(null);
          }}
          role={editing}
        />
      ) : null}

      <DeleteConfirmation
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        entityLabel="Role"
        entityName={deleting?.name ?? ''}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}

function RoleCard({
  role,
  index,
  onEdit,
  onDelete,
}: {
  role: RoleListItem;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const tone = TONE_CLASSES[roleTone(role.slug, index)];
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-panel ">
      <div className={cn('h-0.5', tone.bar)} aria-hidden="true" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn('flex size-8 shrink-0 items-center justify-center rounded-xl shadow-sm', tone.solid)}
              aria-hidden="true"
            >
              <ShieldCheck className="size-4" />
            </span>
            <div className="min-w-0">
              <Link
                to={`/roles/${role.id}`}
                className="block truncate font-semibold text-foreground hover:text-primary hover:underline"
              >
                {role.name}
              </Link>
              <div className="mt-1 flex flex-wrap gap-1">
                {role.isSystem ? <Badge>System</Badge> : null}
                {role.isLocked ? (
                  <Badge tone="primary">
                    <Lock className="size-3" aria-hidden="true" /> Locked
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`More options for ${role.name}`}
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem asChild>
                <Link to={`/roles/${role.id}`}>
                  <KeyRound aria-hidden="true" /> Permissions
                </Link>
              </DropdownMenuItem>
              <PermissionGuard allOf={['roles.edit']}>
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil aria-hidden="true" /> Edit details
                </DropdownMenuItem>
              </PermissionGuard>
              <PermissionGuard allOf={['roles.delete']}>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={role.isSystem}
                  onSelect={onDelete}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 aria-hidden="true" /> {role.isSystem ? 'System roles cannot be deleted' : 'Delete role'}
                </DropdownMenuItem>
              </PermissionGuard>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">
          {role.description ?? 'No description provided.'}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <Stat icon={Users} label="Admins" value={role.adminCount} className={tone.text} />
          <Stat icon={KeyRound} label="Permissions" value={role.permissionCount} className={tone.text} />
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-4">
          <RoleStatusBadge isActive={role.isActive} />
          <div className="flex items-center gap-2">
            <PermissionGuard allOf={['roles.edit']}>
              <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${role.name}`}>
                <Pencil aria-hidden="true" /> Edit
              </Button>
            </PermissionGuard>
            <Button asChild variant="outline" size="sm">
              <Link to={`/roles/${role.id}`}>
                Manage <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  className: string;
}) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2.5">
      <p className={cn('flex items-center gap-1.5 text-xs font-medium', className)}>
        <Icon className="size-3.5" aria-hidden="true" /> {label}
      </p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}
