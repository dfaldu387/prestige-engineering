import type { Attachment, Dispatch } from '@abvigor/shared';
import { AttachmentLinks } from '../../components/common/attachments';
import { DataTable, type Column } from '../../components/common/data-table';
import { Stacked } from '../../components/common/list-page';
import { useAuth } from '../../hooks/use-auth';
import { formatDay, formatNumber } from '../../lib/format';

/** An order shows its dispatches to people who may not open the invoices themselves. */
function InvoiceCopy({ files }: { files: Attachment[] }) {
  return useAuth().can('dispatch.view') ? <AttachmentLinks files={files} /> : null;
}

export const DISPATCH_COLUMNS: Column<Dispatch>[] = [
  {
    key: 'invoice',
    sort: (d) => d.invoiceNo,
    header: 'Invoice',
    cell: (d) => <Stacked top={d.invoiceNo} sub={formatDay(d.date)} />,
  },
  {
    key: 'buyer',
    sort: (d) => d.customerName,
    header: 'Buyer / PO',
    cell: (d) => <Stacked top={d.customerName ?? '—'} sub={d.poNo} />,
  },
  { key: 'part', sort: (d) => d.partNo, header: 'Part', cell: (d) => <Stacked top={d.partNo} sub={d.partName} /> },
  { key: 'job', sort: (d) => d.jobNo, header: 'Job card', cell: (d) => d.jobNo, hideBelow: 'md' },
  {
    key: 'qty',
    sort: (d) => d.qty,
    header: 'Quantity',
    cell: (d) => formatNumber(d.qty),
    className: 'text-right tabular-nums',
  },
  { key: 'vehicle', sort: (d) => d.vehicleNo, header: 'Vehicle', cell: (d) => d.vehicleNo ?? '—', hideBelow: 'lg' },
  { key: 'files', header: 'Invoice copy', cell: (d) => <InvoiceCopy files={d.attachments} />, hideBelow: 'lg' },
];

export const DispatchTable = ({ rows }: { rows: Dispatch[] }) => (
  <DataTable caption="Dispatches" columns={DISPATCH_COLUMNS} rows={rows} rowKey={(d) => d.id} />
);
