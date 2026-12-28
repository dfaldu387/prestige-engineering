import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import type { Backup } from '@abvigor/shared';
import { PageHeader } from '../../components/common/page-header';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { formatDateTime, formatNumber } from '../../lib/format';
import { settingsService } from '../../services/settings.service';

/**
 * Read-only system information. Values come from the running API configuration,
 * so this page never shows stale or invented numbers. No editable settings exist yet.
 */
export function SettingsPage() {
  const info = useQuery({
    queryKey: ['settings', 'system'],
    queryFn: async () => (await settingsService.system()).data,
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" description="System information and the security policy enforced by the API." />
      {info.isPending ? (
        <LoadingSkeleton rows={4} />
      ) : info.isError ? (
        <ErrorState message={info.error.message} onRetry={() => info.refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Application</CardTitle>
              <CardDescription>Where this panel is running</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <dt className="text-muted-foreground">Name</dt>
                <dd className="font-medium text-foreground">{info.data?.appName}</dd>
                <dt className="text-muted-foreground">Environment</dt>
                <dd className="font-medium text-foreground capitalize">{info.data?.environment}</dd>
                <dt className="text-muted-foreground">API version</dt>
                <dd className="font-medium text-foreground">{info.data?.apiVersion}</dd>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Security policy</CardTitle>
              <CardDescription>Enforced by the API on every request</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <dt className="text-muted-foreground">Access token lifetime</dt>
                <dd className="font-medium text-foreground">{info.data?.security.accessTokenTtl}</dd>
                <dt className="text-muted-foreground">Session lifetime (idle)</dt>
                <dd className="font-medium text-foreground">{info.data?.security.refreshTokenTtlDays} days</dd>
                <dt className="text-muted-foreground">Lockout after</dt>
                <dd className="font-medium text-foreground">
                  {info.data?.security.maxFailedLoginAttempts} failed attempts
                </dd>
                <dt className="text-muted-foreground">Lockout duration</dt>
                <dd className="font-medium text-foreground">{info.data?.security.lockoutMinutes} minutes</dd>
                <dt className="text-muted-foreground">Minimum password length</dt>
                <dd className="font-medium text-foreground">{info.data?.security.passwordMinLength} characters</dd>
              </dl>
            </CardContent>
          </Card>
          <DataCard />
        </div>
      )}
    </div>
  );
}

/** Copies of the data: database backups on the server, and all registers as one Excel file. */
function DataCard() {
  const { can } = useAuth();
  const client = useQueryClient();
  const backups = useQuery({
    queryKey: ['settings', 'backups'],
    queryFn: async () => (await api.get<Backup[]>('/settings/backups')).data,
  });
  const backup = useMutation({
    mutationFn: () => api.post<Backup>('/settings/backups'),
    onSuccess: ({ data }) => {
      toast.success(`Backup ${data.name} made`);
      void client.invalidateQueries({ queryKey: ['settings', 'backups'] });
    },
    onError: (err) => toast.error(err.message),
  });
  const excel = useMutation({
    mutationFn: async () => (await import('../../lib/excel/registers')).exportAll(can),
    onError: (err) => toast.error(err.message),
  });
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Backup and export</CardTitle>
        <CardDescription>
          Backups are made by themselves and kept in the Backups folder of the server. Copy them to another disk from
          time to time, together with the uploads folder.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {can('settings.edit') ? (
            <Button size="sm" loading={backup.isPending} onClick={() => backup.mutate()}>
              <DatabaseBackup aria-hidden="true" /> Back up now
            </Button>
          ) : null}
          <Button variant="outline" size="sm" loading={excel.isPending} onClick={() => excel.mutate()}>
            <FileSpreadsheet aria-hidden="true" /> All registers in Excel
          </Button>
        </div>
        {backups.isError ? <p className="text-sm text-destructive">{backups.error.message}</p> : null}
        {backups.data?.length ? (
          <ul className="divide-y divide-border text-sm">
            {backups.data.slice(0, 5).map((b) => (
              <li key={b.name} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>{b.name}</span>
                <span className="text-muted-foreground">
                  {formatDateTime(b.createdAt)} · {formatNumber(Math.ceil(b.size / 1024))} KB
                </span>
              </li>
            ))}
          </ul>
        ) : backups.data ? (
          <p className="text-sm text-muted-foreground">No backup yet.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
