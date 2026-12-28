import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { INSPECTIONS, STAGE_LABELS, type InspectionKind, type Job, type Stage } from '@abvigor/shared';
import { ConfirmDialog } from '../../components/common/confirm-dialog';
import { DataTable } from '../../components/common/data-table';
import { StageTrack } from '../../components/common/job-stages';
import { StatePill } from '../../components/common/list-page';
import { Facts } from '../../components/common/more-details';
import { PageHeader } from '../../components/common/page-header';
import { PrintButton } from '../../components/common/print-button';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { Card, CardHeader, CardTitle } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { JOB_BADGE, useRecord } from '../../lib/erp';
import { formatDay, formatNumber } from '../../lib/format';
import { DispatchDialog } from '../dispatch/dispatch-dialog';
import { DispatchTable } from '../dispatch/dispatch-table';
import { JobworkDialog, ReceiveDialog } from '../jobwork/jobwork-dialog';
import { JobworkTable } from '../jobwork/jobwork-table';
import { INSPECTION_COLUMNS } from '../quality/inspection-columns';
import { JobDialog } from './job-dialog';

const CONFIRM = {
  close: {
    title: 'Close this job card?',
    text: 'It will count as finished with the quantity dispatched so far. You can reopen it later.',
    label: 'Close job card',
  },
  cancel: {
    title: 'Cancel this job card?',
    text: 'Its reports are kept. You can reopen it later.',
    label: 'Cancel job card',
  },
} as const;

export function JobPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const query = useRecord<Job>(`/jobs/${id}`);
  const [dialog, setDialog] = useState<'edit' | 'jobwork' | 'receive' | 'dispatch' | null>(null);
  const [confirm, setConfirm] = useState<keyof typeof CONFIRM | null>(null);
  const act = useMutation({
    mutationFn: (action: string) => api.post(`/jobs/${id}/${action}`),
    onSuccess: () => void client.invalidateQueries(),
    onError: (err) => toast.error(err.message),
    onSettled: () => setConfirm(null),
  });
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingSkeleton />;
  const job = query.data;
  const open = job.status === 'open';

  // Once every piece is out, the next step is to take them back, oldest challan first.
  const out = job.jobwork
    .filter((w) => w.inPcs < (w.outPcs ?? 0))
    .sort((a, b) => a.outDate.localeCompare(b.outDate))[0];
  const allSent = Boolean(out) && job.jobwork.reduce((n, w) => n + (w.outPcs ?? 0), 0) >= job.qty;

  const start = (stage: Stage) => {
    if (stage === 'jobwork') setDialog(allSent ? 'receive' : 'jobwork');
    else if (stage === 'dispatch') setDialog(stage);
    else navigate(`/quality/${stage}/new?job=${job.id}`);
  };
  const right = (stage: Stage) => `${stage === 'jobwork' || stage === 'dispatch' ? stage : 'quality'}.edit`;
  const verb = (stage: Stage) =>
    stage === 'jobwork'
      ? allSent
        ? 'Receive from jobwork'
        : 'Send to jobwork'
      : stage === 'dispatch'
        ? 'Dispatch'
        : `Add ${INSPECTIONS[stage as InspectionKind].short.toLowerCase()} report`;
  const ready = job.accepted - job.dispatched;
  // Any stage can be recorded at any time; the one that is up next is offered first.
  const offered = job.route.filter((s) => can(right(s)) && (s !== 'dispatch' || ready > 0));

  return (
    <div className="space-y-4">
      <PageHeader
        title={job.jobNo}
        description={`${job.partNo} · ${job.partName}`}
        actions={
          <>
            <StatePill badge={JOB_BADGE[job.status]} />
            <PrintButton />
            {can('jobs.edit') && open ? (
              <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>
                <Pencil aria-hidden="true" /> Edit
              </Button>
            ) : null}
            {can('jobs.edit') && open && job.dispatched > 0 ? (
              <Button variant="outline" size="sm" onClick={() => setConfirm('close')}>
                Close
              </Button>
            ) : null}
            {can('jobs.delete') && open && !job.dispatched ? (
              <Button variant="outline" size="sm" onClick={() => setConfirm('cancel')}>
                Cancel job
              </Button>
            ) : null}
            {can('jobs.edit') && !open && job.dispatched < job.qty ? (
              <Button variant="outline" size="sm" loading={act.isPending} onClick={() => act.mutate('reopen')}>
                Reopen
              </Button>
            ) : null}
          </>
        }
      />
      <Card>
        <StageTrack stages={job.stages} current={job.current} />
        {open && offered.length ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
            {[...offered]
              .sort((a, b) => Number(b === job.current) - Number(a === job.current))
              .map((s) => (
                <Button key={s} size="sm" variant={s === job.current ? 'default' : 'outline'} onClick={() => start(s)}>
                  {verb(s)} {s === job.current ? <ArrowRight aria-hidden="true" /> : null}
                </Button>
              ))}
          </div>
        ) : null}
      </Card>
      <Card>
        <Facts
          items={[
            ['Quantity', formatNumber(job.qty)],
            ['Passed / dispatched', `${formatNumber(job.accepted)} / ${formatNumber(job.dispatched)}`],
            ['Due', job.dueDate ? `${formatDay(job.dueDate)}${job.late ? ' (late)' : ''}` : null],
            ['Buyer', job.customerName ?? 'For stock'],
            [
              'Buyer PO',
              job.orderId && can('orders.view') ? (
                <Link className="text-primary hover:underline" to={`/orders/${job.orderId}`}>
                  {job.poNo}
                </Link>
              ) : (
                job.poNo
              ),
            ],
            ['Heat no.', job.heatNo],
            ...(job.remarks ? [['Remarks', job.remarks] as [string, string]] : []),
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Inspection reports</CardTitle>
        </CardHeader>
        <DataTable
          caption="Inspection reports"
          rows={job.inspections}
          rowKey={(r) => r.id}
          columns={INSPECTION_COLUMNS.filter((c) => c.key !== 'part')}
          onRowClick={can('quality.view') ? (r) => navigate(`/quality/${r.kind}/${r.id}`) : undefined}
          emptyState={<EmptyState title="No reports yet" />}
        />
      </Card>
      {job.jobwork.length ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>{STAGE_LABELS.jobwork}</CardTitle>
          </CardHeader>
          <JobworkTable rows={job.jobwork} />
        </Card>
      ) : null}
      {job.dispatches.length ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Dispatches</CardTitle>
          </CardHeader>
          <DispatchTable rows={job.dispatches} />
        </Card>
      ) : null}
      {dialog === 'edit' ? <JobDialog job={job} onClose={() => setDialog(null)} /> : null}
      {dialog === 'jobwork' ? <JobworkDialog record={null} job={job} onClose={() => setDialog(null)} /> : null}
      {dialog === 'receive' && out ? <ReceiveDialog record={out} onClose={() => setDialog(null)} /> : null}
      {dialog === 'dispatch' ? <DispatchDialog job={job} onClose={() => setDialog(null)} /> : null}
      {confirm ? (
        <ConfirmDialog
          open
          onOpenChange={() => setConfirm(null)}
          title={CONFIRM[confirm].title}
          description={CONFIRM[confirm].text}
          confirmLabel={CONFIRM[confirm].label}
          tone={confirm === 'cancel' ? 'destructive' : 'default'}
          loading={act.isPending}
          onConfirm={() => act.mutate(confirm)}
        />
      ) : null}
    </div>
  );
}
