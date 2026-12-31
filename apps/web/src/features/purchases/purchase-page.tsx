import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, LockOpen, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { placeOfSupply, type Purchase } from '@abvigor/shared';
import { AttachmentLinks } from '../../components/common/attachments';
import { DataTable, type Column } from '../../components/common/data-table';
import { Facts } from '../../components/common/more-details';
import { StatePill } from '../../components/common/list-page';
import { PageHeader } from '../../components/common/page-header';
import { PdfButton } from '../../components/common/pdf-button';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { ORDER_STATE_BADGE, useRecord } from '../../lib/erp';
import { formatDay, formatMoney, formatNumber } from '../../lib/format';
import { DeleteButton } from '../masters/record-actions';
import { PurchaseDialog } from './purchase-dialog';
import { PURCHASE_PATHS } from './purchases-page';

type Row = Purchase['lines'][number] & { sr: number };

export function PurchasePage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const query = useRecord<Purchase>(`/purchases/${id}`);
  const client = useQueryClient();
  const close = useMutation({
    mutationFn: (closed: boolean) => api.patch(`/purchases/${id}/closed`, { closed }),
    onSuccess: (_data, closed) => {
      toast.success(closed ? 'Order closed' : 'Order opened again');
      return client.invalidateQueries();
    },
    onError: (err) => toast.error(err.message),
  });
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingSkeleton />;
  const p = query.data;
  const isOrder = p.kind === 'order';
  const name = `${isOrder ? 'Purchase order' : 'Purchase bill'} ${p.number}`;
  const list = PURCHASE_PATHS[p.kind];
  const amount = (value: number | null) => (value === null ? '' : formatMoney(value));
  const right = 'text-right tabular-nums';
  const progress: Column<Row>[] = isOrder
    ? [
        { key: 'billed', header: 'Billed', cell: (l) => formatNumber(l.billed), className: right },
        {
          key: 'left',
          header: 'Still to be billed',
          cell: (l) =>
            l.qty === null || p.closed ? '—' : formatNumber(Math.max(Number((l.qty - l.billed).toFixed(3)), 0)),
          className: right,
        },
      ]
    : [
        {
          key: 'order',
          header: 'Against order',
          cell: (l) =>
            l.orderId ? (
              <Link className="text-primary hover:underline" to={`${PURCHASE_PATHS.order}/${l.orderId}`}>
                {l.orderNo}
              </Link>
            ) : (
              '—'
            ),
        },
      ];
  return (
    <div className="space-y-4">
      <PageHeader
        title={name}
        description={p.supplier.name}
        actions={
          <>
            {p.state ? <StatePill badge={ORDER_STATE_BADGE[p.state]} /> : null}
            <PdfButton to={`/print/purchases/${p.id}`} />
            {can('purchases.edit') && isOrder && p.state !== 'billed' ? (
              <Button variant="outline" size="sm" loading={close.isPending} onClick={() => close.mutate(!p.closed)}>
                {p.closed ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                {p.closed ? 'Open again' : 'Close order'}
              </Button>
            ) : null}
            {can('purchases.edit') ? (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" /> Edit
              </Button>
            ) : null}
            {can('purchases.delete') ? (
              <DeleteButton
                iconOnly={false}
                path={`/purchases/${p.id}`}
                name={name}
                what={isOrder ? 'purchase order' : 'purchase bill'}
                onDeleted={() => navigate(list, { replace: true })}
              />
            ) : null}
          </>
        }
      />
      <Card>
        <Facts
          items={[
            ['Date', formatDay(p.date)],
            ['Reference', p.reference],
            ...((isOrder
              ? [
                  ['Delivery', formatDay(p.deliveryDate)],
                  ['Delivery at', p.deliveryAt],
                  ['Payment term', p.paymentTerm],
                  ['Discount', p.discount ? formatMoney(p.discount) : null],
                ]
              : [['Purchase order date', formatDay(p.orderDate)]]) as Array<[string, string | null]>),
            ['Place of supply', placeOfSupply(p.supplier)],
            ['Grand total', formatMoney(p.total)],
            ['Documents', p.attachments.length ? <AttachmentLinks key="a" files={p.attachments} /> : null],
            ['Note', p.note],
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <DataTable<Row>
          caption="Items"
          rows={p.lines.map((l, i) => ({ ...l, sr: i + 1 }))}
          rowKey={(l) => String(l.sr)}
          columns={[
            { key: 'item', header: 'Item', cell: (l) => <span className="font-medium">{l.item}</span> },
            { key: 'hsn', header: 'HSN/SAC', cell: (l) => l.hsn ?? '—' },
            {
              key: 'qty',
              header: 'Quantity',
              cell: (l) => (l.qty === null ? '' : formatNumber(l.qty)),
              className: right,
            },
            { key: 'rate', header: 'Rate', cell: (l) => amount(l.rate), className: right },
            isOrder
              ? { key: 'discount', header: 'Discount', cell: (l) => amount(l.discount), className: right }
              : { key: 'packing', header: 'P & F', cell: (l) => amount(l.packing), className: right },
            { key: 'gst', header: 'GST %', cell: (l) => l.gst, className: right },
            { key: 'taxable', header: 'Taxable', cell: (l) => amount(l.taxable), className: right },
            ...progress,
          ]}
        />
      </Card>
      {isOrder ? (
        <Card className="overflow-hidden">
          <h2 className="px-4 py-3 text-sm font-semibold">Bills against this order</h2>
          <DataTable<Purchase['bills'][number] & { key: string }>
            caption="Bills against this order"
            rows={p.bills.map((b, i) => ({ ...b, key: `${b.id}-${i}` }))}
            rowKey={(b) => b.key}
            onRowClick={(b) => navigate(`${PURCHASE_PATHS.bill}/${b.id}`)}
            emptyState={<p className="p-4 text-sm text-muted-foreground">None yet. Choose this order on the bill.</p>}
            columns={[
              { key: 'number', header: 'Bill no.', cell: (b) => <span className="font-medium">{b.number}</span> },
              { key: 'date', header: 'Date', cell: (b) => formatDay(b.date) },
              { key: 'item', header: 'Item', cell: (b) => b.item },
              {
                key: 'qty',
                header: 'Quantity',
                cell: (b) => (b.qty === null ? '' : formatNumber(b.qty)),
                className: right,
              },
              { key: 'taxable', header: 'Taxable', cell: (b) => amount(b.taxable), className: right },
            ]}
          />
        </Card>
      ) : null}
      <Link to={list} className="inline-block text-sm text-primary hover:underline">
        Back to {isOrder ? 'supplier purchase orders' : 'purchase bills'}
      </Link>
      {editing ? <PurchaseDialog kind={p.kind} record={p} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}
