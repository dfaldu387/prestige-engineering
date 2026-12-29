import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { ORDER_STATES, type BuyerOrderListItem } from '@abvigor/shared';
import { ListPage, Stacked, StatePill } from '../../components/common/list-page';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { ORDER_BADGE } from '../../lib/erp';
import { formatDay, formatNumber, shopToday } from '../../lib/format';
import { OrderDialog } from './order-dialog';

export function OrdersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const add = can('orders.edit') ? (
    <Button size="sm" onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" /> New order
    </Button>
  ) : undefined;
  const today = shopToday();
  return (
    <>
      <ListPage<BuyerOrderListItem>
        title="Buyer purchase orders"
        path="/orders"
        register="orders"
        actions={add}
        filters={[
          {
            name: 'state',
            label: 'Status',
            options: [
              { value: '', label: 'All orders' },
              ...ORDER_STATES.map((s) => ({ value: s, label: ORDER_BADGE[s][1] })),
            ],
          },
        ]}
        searchPlaceholder="Search PO, buyer, invoice or part"
        empty={{ title: 'No buyer orders yet', description: 'Type one in, or scan the buyer’s PO.', action: add }}
        onRowClick={(o) => navigate(`/orders/${o.id}`)}
        columns={[
          { key: 'po', sort: true, header: 'PO', cell: (o) => <Stacked top={o.poNo} sub={formatDay(o.poDate)} /> },
          { key: 'buyer', sort: true, header: 'Buyer', cell: (o) => o.customerName },
          {
            key: 'delivery',
            sort: true,
            header: 'Delivery',
            cell: (o) => {
              const late = o.deliveryDate && o.deliveryDate < today && ['open', 'partial'].includes(o.state);
              return (
                <span className={late ? 'font-medium text-destructive' : undefined}>
                  {formatDay(o.deliveryDate)}
                  {late ? ' (late)' : ''}
                </span>
              );
            },
          },
          { key: 'items', sort: true, header: 'Items', cell: (o) => o.items, className: 'text-right', hideBelow: 'md' },
          {
            key: 'qty',
            sort: true,
            header: 'Ordered pcs',
            cell: (o) => formatNumber(o.qty),
            className: 'text-right tabular-nums',
          },
          {
            key: 'invoice',
            sort: true,
            header: 'Sales invoice',
            cell: (o) => o.salesInvoiceNo ?? '—',
            hideBelow: 'md',
          },
          {
            key: 'sent',
            sort: true,
            header: 'Invoiced pcs',
            cell: (o) => formatNumber(o.dispatched),
            className: 'text-right tabular-nums',
          },
          { key: 'state', sort: true, header: 'Status', cell: (o) => <StatePill badge={ORDER_BADGE[o.state]} /> },
        ]}
      />
      {adding ? (
        <OrderDialog order={null} onClose={() => setAdding(false)} onSaved={(id) => navigate(`/orders/${id}`)} />
      ) : null}
    </>
  );
}
