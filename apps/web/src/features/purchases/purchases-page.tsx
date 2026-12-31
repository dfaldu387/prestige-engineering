import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import type { PurchaseKind, PurchaseListItem } from '@abvigor/shared';
import { ListPage, Stacked, StatePill } from '../../components/common/list-page';
import type { Column } from '../../components/common/data-table';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { ORDER_STATE_BADGE } from '../../lib/erp';
import { formatDay, formatMoney } from '../../lib/format';
import { PurchaseDialog } from './purchase-dialog';

export const PURCHASE_PATHS: Record<PurchaseKind, string> = { order: '/supplier-orders', bill: '/purchase-bills' };

function PurchasesPage({ kind }: { kind: PurchaseKind }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const isOrder = kind === 'order';
  const open = (id: string) => navigate(`${PURCHASE_PATHS[kind]}/${id}`);
  const add = can('purchases.edit') ? (
    <Button size="sm" onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" /> {isOrder ? 'New supplier order' : 'New bill'}
    </Button>
  ) : undefined;
  const delivery: Column<PurchaseListItem>[] = isOrder
    ? [{ key: 'delivery', sort: true, header: 'Delivery', cell: (p) => formatDay(p.deliveryDate), hideBelow: 'md' }]
    : [];
  const state: Column<PurchaseListItem>[] = isOrder
    ? [
        {
          key: 'state',
          sort: true,
          header: 'Status',
          cell: (p) => (p.state ? <StatePill badge={ORDER_STATE_BADGE[p.state]} /> : null),
        },
      ]
    : [];
  return (
    <>
      <ListPage<PurchaseListItem>
        title={isOrder ? 'Supplier purchase orders' : 'Purchase bills'}
        description={isOrder ? 'Orders given to suppliers by PRESTIGE (INDIA)' : 'Bills received from suppliers'}
        path="/purchases"
        query={{ kind }}
        register={isOrder ? 'supplierOrders' : 'purchaseBills'}
        actions={add}
        searchPlaceholder="Search number, supplier, reference or item"
        filters={
          isOrder
            ? [
                {
                  name: 'state',
                  label: 'Status',
                  options: [
                    { value: '', label: 'All orders' },
                    { value: 'open', label: 'Still to be billed' },
                    { value: 'billed', label: 'Billed' },
                    { value: 'closed', label: 'Closed' },
                  ],
                },
              ]
            : undefined
        }
        empty={{ title: isOrder ? 'No supplier orders yet' : 'No purchase bills yet', action: add }}
        onRowClick={(p) => open(p.id)}
        columns={[
          {
            key: 'number',
            sort: true,
            header: isOrder ? 'Order no.' : 'Bill no.',
            cell: (p) => <span className="font-medium">{p.number}</span>,
          },
          { key: 'date', sort: true, header: 'Date', cell: (p) => formatDay(p.date) },
          { key: 'supplier', sort: true, header: 'Supplier', cell: (p) => <Stacked top={p.supplierName} /> },
          { key: 'reference', sort: true, header: 'Reference', cell: (p) => p.reference ?? '—', hideBelow: 'md' },
          ...delivery,
          {
            key: 'taxable',
            sort: true,
            header: 'Taxable',
            cell: (p) => formatMoney(p.taxable),
            className: 'text-right tabular-nums',
            hideBelow: 'md',
          },
          {
            key: 'total',
            sort: true,
            header: 'Grand total',
            cell: (p) => formatMoney(p.total),
            className: 'text-right tabular-nums',
          },
          ...state,
        ]}
      />
      {adding ? <PurchaseDialog kind={kind} record={null} onClose={() => setAdding(false)} onSaved={open} /> : null}
    </>
  );
}

// Each has its own key, so that moving between the two lists starts afresh.
export const SupplierOrdersPage = () => <PurchasesPage key="order" kind="order" />;
export const PurchaseBillsPage = () => <PurchasesPage key="bill" kind="bill" />;
