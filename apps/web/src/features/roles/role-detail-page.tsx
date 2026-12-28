import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, Pencil, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '../../components/common/page-header';
import { PermissionMatrix } from '../../components/common/permission-matrix';
import { ConfirmDialog } from '../../components/common/confirm-dialog';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { PermissionGuard } from '../../components/common/permission-guard';
import { RoleStatusBadge } from '../../components/common/status-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { ApiError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { permissionsService, type PermissionGroup } from '../../services/permissions.service';
import { rolesService } from '../../services/roles.service';
import { ROLES_QUERY_KEY } from './roles-page';
import { RoleFormDialog } from './role-form-dialog';
import { roleKeyLabel } from './role-labels';

export function RoleDetailPage() {
  const { roleId = '' } = useParams();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const canAssign = can('permissions.assign');

  const role = useQuery({
    queryKey: ['role', roleId],
    queryFn: async () => (await rolesService.get(roleId)).data,
    placeholderData: keepPreviousData,
    enabled: Boolean(roleId),
  });
  const catalogue = useQuery({
    queryKey: ['permissions', 'grouped'],
    queryFn: async () => (await permissionsService.grouped()).data as PermissionGroup[],
  });
  const flat = useMemo(() => (catalogue.data ?? []).flatMap((g) => g.permissions), [catalogue.data]);

  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const saved = useMemo(() => new Set(role.data?.permissionIds ?? []), [role.data]);
  const selected = draft ?? saved;
  const isLocked = role.data?.isLocked ?? false;
  const readOnly = !canAssign || isLocked;

  const diff = useMemo(() => {
    const added = [...selected].filter((id) => !saved.has(id));
    const removed = [...saved].filter((id) => !selected.has(id));
    const name = (id: string) => flat.find((p) => p.id === id)?.key ?? id;
    return { added: added.map(name), removed: removed.map(name), addedIds: added, removedIds: removed };
  }, [selected, saved, flat]);
  const dirty = diff.added.length + diff.removed.length > 0;

  const save = useMutation({
    mutationFn: () => rolesService.setPermissions(roleId, [...selected]),
    onSuccess: (res) => {
      toast.success(`Permissions saved (${res.data.added.length} added, ${res.data.removed.length} removed)`);
      setDraft(null);
      setConfirmOpen(false);
      queryClient.setQueryData(['role', roleId], res.data.role);
      void queryClient.invalidateQueries({ queryKey: ROLES_QUERY_KEY });
    },
    onError: (err: unknown) => {
      setConfirmOpen(false);
      toast.error(err instanceof ApiError ? err.message : 'Could not save permissions');
    },
  });

  if (role.isError) {
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState
          message={
            role.error instanceof ApiError && role.error.status === 404
              ? 'This role does not exist or was deleted.'
              : role.error.message
          }
          onRetry={() => role.refetch()}
        />
      </div>
    );
  }

  const data = role.data;
  return (
    <div className="space-y-4">
      <BackLink />
      <PageHeader
        title={data?.name ?? 'Role'}
        description={data?.description ?? 'Choose what this role can see and do.'}
        actions={
          data ? (
            <PermissionGuard allOf={['roles.edit']}>
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil aria-hidden="true" /> Edit details
              </Button>
            </PermissionGuard>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Role summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!data ? (
              <LoadingSkeleton rows={3} />
            ) : (
              <>
                <Row label="Status">
                  <RoleStatusBadge isActive={data.isActive} />
                </Row>
                <Row label="Type">
                  {data.isSystem ? <Badge>System role</Badge> : <Badge>Custom</Badge>}
                  {isLocked ? (
                    <Badge tone="primary">
                      <Lock className="size-3" aria-hidden="true" /> Locked
                    </Badge>
                  ) : null}
                </Row>
                <Row label="Admins assigned">
                  <span className="tabular-nums">{data.adminCount}</span>
                </Row>
                <Row label="Permissions">
                  <span className="tabular-nums" data-testid="perm-count">
                    {selected.size}
                  </span>
                  <span className="text-muted-foreground"> of {flat.length}</span>
                </Row>
                <Row label="Last updated">{formatDate(data.updatedAt)}</Row>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Permission matrix</CardTitle>
              <CardDescription>
                {isLocked
                  ? 'The Super Admin role always holds every permission, so it cannot be edited.'
                  : readOnly
                    ? 'You can view this role’s permissions. Changing them requires the “Assign permissions” permission.'
                    : 'Tick what this role may do. Changes are previewed before they are saved.'}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {dirty ? (
                <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                  Discard
                </Button>
              ) : null}
              <PermissionGuard allOf={['permissions.assign']}>
                <Button
                  onClick={() => setConfirmOpen(true)}
                  disabled={!dirty || readOnly}
                  title={!dirty ? 'No changes to save' : undefined}
                >
                  <Save aria-hidden="true" /> Review &amp; save
                </Button>
              </PermissionGuard>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {catalogue.isPending || role.isPending ? (
              <LoadingSkeleton rows={6} />
            ) : catalogue.isError ? (
              <ErrorState message={catalogue.error.message} onRetry={() => catalogue.refetch()} />
            ) : (catalogue.data ?? []).length === 0 ? (
              <EmptyState title="No permissions in the catalogue" />
            ) : (
              <PermissionMatrix
                groups={catalogue.data ?? []}
                selected={selected}
                onChange={(next) => setDraft(next)}
                readOnly={readOnly}
              />
            )}
            {dirty ? (
              <div
                role="status"
                className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
              >
                <p className="font-medium">Unsaved changes</p>
                <p className="mt-1">
                  {diff.added.length} to grant, {diff.removed.length} to remove.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Save permissions for ${data?.name ?? 'this role'}?`}
        description="These changes apply immediately to every admin who holds this role. Their next request uses the new permissions."
        confirmLabel="Confirm and save"
        loading={save.isPending}
        onConfirm={() => save.mutate()}
      >
        <ChangeList title="Granting" items={diff.added} tone="success" />
        <ChangeList title="Removing" items={diff.removed} tone="danger" />
      </ConfirmDialog>

      {editOpen && data ? (
        <RoleFormDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          role={{
            id: data.id,
            name: data.name,
            slug: data.slug,
            description: data.description,
            isSystem: data.isSystem,
            isActive: data.isActive,
            isLocked,
            permissionCount: data.permissionCount,
            adminCount: data.adminCount,
          }}
        />
      ) : null}
    </div>
  );
}

function BackLink() {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
      <Link to="/roles">
        <ArrowLeft aria-hidden="true" /> All roles
      </Link>
    </Button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex flex-wrap items-center justify-end gap-1 text-right font-medium text-foreground">
        {children}
      </span>
    </div>
  );
}

function ChangeList({ title, items, tone }: { title: string; items: string[]; tone: 'success' | 'danger' }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-sm font-medium text-foreground">
        {title} <span className="text-muted-foreground">({items.length})</span>
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {items.map((k) => (
          <li key={k}>
            <Badge tone={tone}>{roleKeyLabel(k)}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}
