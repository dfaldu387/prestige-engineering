import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { COMPANIES, lineTaxable, type BuyerOrder, type BuyerOrderLine, type JobListItem } from '@abvigor/shared';
import { AttachmentLinks } from '../../components/common/attachments';
import { DataTable } from '../../components/common/data-table';
import { DispatchTable } from '../dispatch/dispatch-table';
import { Facts, MoreDetails } from '../../components/common/more-details';
import { Stacked, StatePill } from '../../components/common/list-page';
import { PageHeader } from '../../components/common/page-header';
import { PdfButton } from '../../components/common/pdf-button';
import { PrintButton } from '../../components/common/print-button';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { Card, CardHeader, CardTitle } from '../../components/ui/card';
import { ConfirmDialog } from '../../components/common/confirm-dialog';
import { useAuth } from '../../hooks/use-auth';
import { actionLabel } from '../../lib/activity';
import { api } from '../../lib/api';
import { ORDER_BADGE, useRecord } from '../../lib/erp';
import { formatDateTime, formatDay, formatMoney, formatNumber } from '../../lib/format';
import { JobDialog, type JobSeed } from '../jobs/job-dialog';
import { JobTable } from '../jobs/job-table';
import { OrderDialog } from './order-dialog';

export function OrderPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const query = useRecord<BuyerOrder>(`/orders/${id}`);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [raising, setRaising] = useState<JobSeed | null>(null);
  const change = useMutation({
    mutationFn: (action: 'cancel' | 'reopen') => api.post(`/orders/${id}/${action}`),
    onSuccess: () => void client.invalidateQueries(),
    onError: (err) => toast.error(err.message),
    onSettled: () => setCancelling(false),
  });
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingSkeleton />;
  const o = query.data;
  const live = o.state !== 'cancelled';
  const raise = (l: BuyerOrderLine) =>
    setRaising({ orderLineId: l.id, partId: l.partId, qty: l.pcs - l.planned, dueDate: o.deliveryDate });

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Order ${o.poNo}`}
        description={o.customerName}
        actions={
          <>
            <StatePill badge={ORDER_BADGE[o.state]} />
            <PdfButton to={`/print/orders/${o.id}`} label="Sales order PDF" />
            <PrintButton />
            {live && can('orders.edit') ? (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" /> Edit
              </Button>
            ) : null}
            {['open', 'partial', 'over'].includes(o.state) && can('orders.delete') ? (
              <Button variant="outline" size="sm" onClick={() => setCancelling(true)}>
                Cancel order
              </Button>
            ) : null}
            {!live && can('orders.edit') ? (
              <Button variant="outline" size="sm" loading={change.isPending} onClick={() => change.mutate('reopen')}>
                Reopen
              </Button>
            ) : null}
          </>
        }
      />
      <Card>
        <Facts
          items={[
            ['Order taken by', COMPANIES[o.company].name],
            ['PO date', formatDay(o.poDate)],
            ['Delivery', formatDay(o.deliveryDate)],
            ['Sales invoice', o.salesInvoiceNo],
            ['Invoice date', formatDay(o.salesInvoiceDate)],
            ['Currency', o.currency],
            ['Documents', o.attachments.length ? <AttachmentLinks key="a" files={o.attachments} /> : null],
            ['Remarks', o.remarks],
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Items</CardTitle>
        </CardHeader>
        <DataTable<BuyerOrderLine>
          caption="Order items"
          rows={o.lines}
          rowKey={(l) => l.id}
          columns={[
            {
              key: 'part',
              header: 'Part',
              cell: (l) => (
                <div className={l.type === 'SUB-ITEM' ? 'pl-5' : undefined}>
                  <Stacked
                    top={`${l.type === 'SUB-ITEM' ? '↳ ' : ''}${l.partNo}`}
                    sub={[...new Set([l.partName, l.buyerPartNo, l.description])].filter(Boolean).join(' · ')}
                  />
                </div>
              ),
            },
            {
              key: 'qty',
              header: 'Ordered',
              cell: (l) => (
                <Stacked
                  top={`${formatNumber(l.qty)} ${l.unit}`}
                  sub={l.pcs === l.qty ? null : `${formatNumber(l.pcs)} pcs`}
                />
              ),
              className: 'text-right tabular-nums',
            },
            {
              key: 'rate',
              header: 'Rate',
              cell: (l) =>
                l.rate === null ? (
                  '—'
                ) : (
                  <Stacked top={formatMoney(l.rate)} sub={l.gst === null ? null : `GST ${l.gst}%`} />
                ),
              className: 'text-right tabular-nums',
              hideBelow: 'md',
            },
            {
              key: 'amount',
              header: 'Amount',
              cell: (l) => (l.rate === null ? '—' : formatMoney(lineTaxable(l) ?? 0)),
              className: 'text-right tabular-nums',
              hideBelow: 'md',
            },
            {
              key: 'sent',
              header: 'Invoiced',
              cell: (l) => `${formatNumber(l.invoicedQty)} ${l.unit}`,
              className: 'text-right tabular-nums',
            },
            {
              key: 'left',
              header: 'Balance',
              cell: (l) => `${formatNumber(Number((l.qty - l.invoicedQty).toFixed(3)))} ${l.unit}`,
              className: 'text-right tabular-nums',
            },
            {
              key: 'act',
              header: <span className="sr-only">Actions</span>,
              className: 'text-right',
              cell: (l) =>
                live && can('jobs.edit') && l.planned < l.pcs ? (
                  <Button size="sm" onClick={() => raise(l)}>
                    <ClipboardList aria-hidden="true" /> Raise job card
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
      {can('jobs.view') ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Job cards</CardTitle>
          </CardHeader>
          <JobTable
            rows={o.jobs}
            onOpen={(j: JobListItem) => navigate(`/jobs/${j.id}`)}
            empty={
              <EmptyState title="No job cards yet" description="Raise one from an item above to start production." />
            }
          />
        </Card>
      ) : null}
      {o.dispatches.length ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Dispatches</CardTitle>
          </CardHeader>
          <DispatchTable rows={o.dispatches} />
        </Card>
      ) : null}
      <MoreDetails label="History" open={false}>
        <ul className="space-y-1 text-sm">
          {o.history.map((h) => (
            <li key={h.id}>
              {actionLabel(h.action)}{' '}
              <span className="text-muted-foreground">
                by {h.by ?? 'System'}, {formatDateTime(h.at)}
              </span>
            </li>
          ))}
        </ul>
      </MoreDetails>
      <Link to="/orders" className="inline-block text-sm text-primary hover:underline">
        Back to buyer orders
      </Link>
      {editing ? <OrderDialog order={o} onClose={() => setEditing(false)} /> : null}
      {raising ? (
        <JobDialog job={null} seed={raising} onClose={() => setRaising(null)} onSaved={(j) => navigate(`/jobs/${j}`)} />
      ) : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel order ${o.poNo}?`}
        description="It cannot be edited while cancelled. You can reopen it later."
        confirmLabel="Cancel order"
        tone="destructive"
        loading={change.isPending}
        onConfirm={() => change.mutate('cancel')}
      />
    </div>
  );
}
