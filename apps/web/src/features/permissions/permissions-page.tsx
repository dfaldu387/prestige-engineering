import { useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { PageHeader } from '../../components/common/page-header';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { permissionsService } from '../../services/permissions.service';

/** Read-only catalogue of every permission key. Keys are created by the system, not by admins. */
export function PermissionsPage() {
  const groups = useQuery({
    queryKey: ['permissions', 'grouped'],
    queryFn: async () => (await permissionsService.grouped()).data,
  });
  return (
    <div className="space-y-4">
      <PageHeader
        title="Permission Catalogue"
        description="Every permission the system enforces. Assign them to roles from the Roles page."
      />
      {groups.isPending ? (
        <LoadingSkeleton rows={6} />
      ) : groups.isError ? (
        <ErrorState message={groups.error.message} onRetry={() => groups.refetch()} />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {groups.data?.map((g) => (
            <Card key={g.module}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-primary" aria-hidden="true" />
                  <CardTitle>{g.category}</CardTitle>
                </div>
                <CardDescription>
                  {g.permissions.length} permission{g.permissions.length === 1 ? '' : 's'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {g.permissions.map((p) => (
                    <li key={p.id} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{p.label}</p>
                        <p className="text-xs text-muted-foreground">{p.description}</p>
                      </div>
                      <Badge className="shrink-0 font-mono">{p.key}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
