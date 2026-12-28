import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ClipboardCheck, ClipboardList, FileText, PackageCheck, Plus, Workflow } from 'lucide-react';
import { STAGE_LABELS, type ActivityItem, type ErpSummary } from '@abvigor/shared';
import { PageHeader } from '../../components/common/page-header';
import { StatCard } from '../../components/common/stat-card';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { activitySummary } from '../../lib/activity';
import { api } from '../../lib/api';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import { dashboardService } from '../../services/dashboard.service';

/** What is running, what is stuck and what to do next. Cards show only what the user may open. */
export function DashboardPage() {
  const { can } = useAuth();
  const summary = useQuery({
    queryKey: ['summary'],
    queryFn: async () => (await api.get<ErpSummary>('/summary')).data,
    refetchInterval: 120_000,
  });
  const activity = useQuery({
    queryKey: ['dashboard', 'activity'],
    queryFn: () => dashboardService.activity('30d', 1, 8),
    enabled: can('users.view'),
  });
  const s = summary.data;
  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const cards = [
    {
      permission: 'orders.view',
      to: '/orders?state=open',
      label: 'Buyer orders to complete',
      value: s?.openOrders,
      icon: FileText,
      tone: 'brand' as const,
    },
    {
      permission: 'jobs.view',
      to: '/jobs?status=open',
      label: 'Open job cards',
      value: s?.openJobs,
      icon: ClipboardList,
      tone: 'blue' as const,
      hint: s?.lateJobs ? `${formatNumber(s.lateJobs)} late` : 'None late',
    },
    {
      permission: 'jobwork.view',
      to: '/jobwork?state=pending',
      label: 'Pieces at jobwork',
      value: s?.jobworkPcs,
      icon: Workflow,
      tone: 'orange' as const,
      hint: s ? `${formatNumber(s.jobworkKgs)} kg outside` : undefined,
    },
    {
      permission: 'jobwork.view',
      to: '/jobwork?state=invoice_pending',
      label: 'Processor invoices pending',
      value: s?.invoicesPending,
      icon: FileText,
      tone: 'orange' as const,
    },
    {
      permission: 'quality.view',
      to: '/quality/finalqc',
      label: 'Inspections today',
      value: s?.inspectionsToday,
      icon: ClipboardCheck,
      tone: 'teal' as const,
      hint: s && s.passRate !== null ? `${s.passRate}% passed in 30 days` : 'No reports in 30 days',
    },
    {
      permission: 'dispatch.view',
      to: '/dispatch',
      label: 'Pieces ready to dispatch',
      value: s?.readyToDispatch,
      icon: PackageCheck,
      tone: 'teal' as const,
    },
  ].filter((c) => can(c.permission));
  const quick = (
    [
      ['Jobwork', '/jobwork?new=1', 'jobwork.edit'],
      ['Processor master', '/masters/processors', 'masters.edit'],
      ['Receiving QC', '/quality/receiving/new', 'quality.edit'],
      ['Cutting QC', '/quality/cutting/new', 'quality.edit'],
    ] as const
  ).filter(([, , permission]) => can(permission));
  const most = Math.max(...(s?.byStage.map((x) => x.count) ?? []), 1);

  return (
    <div className="space-y-4">
      <PageHeader title="Overview" description={today} />
      {summary.isError ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
            {cards.map(({ to, permission: _permission, ...c }) => (
              <Link key={to} to={to} className="rounded-lg transition-shadow hover:shadow-lift">
                <StatCard {...c} loading={summary.isPending} />
              </Link>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {can('jobs.view') ? (
              <Card>
                <CardHeader>
                  <CardTitle>Where jobs are waiting</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1">
                    {s?.byStage.map((x) => (
                      <li key={x.stage}>
                        <Link
                          to={`/jobs?status=open&stage=${x.stage}`}
                          className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 rounded px-1 py-1.5 text-sm hover:bg-muted"
                        >
                          <span>{STAGE_LABELS[x.stage]}</span>
                          <span className="h-2 rounded-full bg-muted" aria-hidden="true">
                            <span
                              className="block h-2 rounded-full bg-primary"
                              style={{ width: `${(x.count / most) * 100}%` }}
                            />
                          </span>
                          <span className="text-right font-semibold tabular-nums">{x.count}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Needs attention</CardTitle>
              </CardHeader>
              <CardContent>
                {!s ? (
                  <LoadingSkeleton rows={3} />
                ) : s.alerts.length ? (
                  <ul className="divide-y divide-border">
                    {s.alerts.map((a) => (
                      <li key={a.to + a.title}>
                        <Link to={a.to} className="flex items-start gap-2.5 py-2 text-sm hover:text-primary">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                          <span>
                            <span className="font-medium">{a.title}</span>
                            <span className="block text-xs text-muted-foreground">{a.detail}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Nothing is late or rejected" />
                )}
              </CardContent>
            </Card>
            {can('jobwork.view') ? (
              <Card>
                <CardHeader>
                  <CardTitle>Material with processors</CardTitle>
                </CardHeader>
                <CardContent>
                  {!s ? (
                    <LoadingSkeleton rows={3} />
                  ) : s.processors.length ? (
                    <ul className="divide-y divide-border">
                      {s.processors.map((p) => (
                        <li key={p.id}>
                          <Link
                            to={`/jobwork?state=pending&processorId=${p.id}`}
                            className="flex justify-between gap-3 py-2 text-sm hover:text-primary"
                          >
                            <span>{p.name}</span>
                            <span className="tabular-nums">
                              <span className="font-semibold">{formatNumber(p.pcs)} pcs</span> · {formatNumber(p.kgs)}{' '}
                              kg
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="Nothing is outside" />
                  )}
                </CardContent>
              </Card>
            ) : null}
            {can('quality.view') ? (
              <Card>
                <CardHeader>
                  <CardTitle>Inspection results, last 30 days</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-3 gap-3 text-center">
                    {(
                      [
                        ['Accepted', s?.quality.accepted, 'text-success'],
                        ['Under deviation', s?.quality.deviation, 'text-warning'],
                        ['Rejected', s?.quality.rejected, 'text-destructive'],
                      ] as const
                    ).map(([label, count, tone]) => (
                      <div key={label} className="flex flex-col-reverse rounded-md bg-muted px-2 py-3">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className={`text-2xl font-semibold tabular-nums ${tone}`}>{count ?? '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </>
      )}
      {quick.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Quick entry</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {quick.map(([label, to]) => (
              <Link
                key={to}
                to={to}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
              >
                {label}
                <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}
      {activity.data?.data.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {activity.data.data.map((r: ActivityItem) => (
                <li key={r.id} className="flex justify-between gap-3 py-1.5 text-sm">
                  <span>
                    {activitySummary(r.action, r.metadata)}{' '}
                    <span className="text-muted-foreground">by {r.actorName ?? 'System'}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground" title={formatDateTime(r.createdAt)}>
                    {formatRelative(r.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
