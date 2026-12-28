import { expectedKg, type Jobwork } from '@abvigor/shared';
import { DataTable, type Column } from '../../components/common/data-table';
import { Stacked, StatePill } from '../../components/common/list-page';
import { formatDay, formatNumber, shopToday } from '../../lib/format';

export function jobworkBadge(w: Jobwork): Parameters<typeof StatePill>[0]['badge'] {
  if (w.inPcs >= w.outPcs) return w.invoiceReceived ? ['success', 'Completed'] : ['primary', 'Invoice pending'];
  if (w.dueDate && w.dueDate < shopToday()) return ['danger', 'Overdue'];
  return ['warning', w.inPcs ? 'Part received' : 'Outside'];
}

export const JOBWORK_COLUMNS: Column<Jobwork>[] = [
  { key: 'challan', header: 'Challan', cell: (w) => <Stacked top={w.challanNo} sub={formatDay(w.outDate)} /> },
  { key: 'processor', header: 'Processor', cell: (w) => <Stacked top={w.processorName} sub={w.process} /> },
  { key: 'part', header: 'Part', cell: (w) => <Stacked top={w.partNo} sub={w.jobNo ?? w.partName} />, hideBelow: 'md' },
  {
    key: 'out',
    header: 'Sent',
    cell: (w) => (
      <Stacked top={formatNumber(w.outPcs)} sub={w.outKgs === null ? null : `${formatNumber(w.outKgs)} kg`} />
    ),
    className: 'text-right tabular-nums',
  },
  {
    key: 'in',
    header: 'Back',
    cell: (w) => <Stacked top={formatNumber(w.inPcs)} sub={w.inKgs ? `${formatNumber(w.inKgs)} kg` : null} />,
    className: 'text-right tabular-nums',
  },
  {
    key: 'balance',
    header: 'Balance',
    cell: (w) => formatNumber(w.outPcs - w.inPcs),
    className: 'text-right tabular-nums',
    hideBelow: 'lg',
  },
  {
    key: 'gap',
    header: 'Weight gap',
    cell: (w) => {
      // Compared once the weight is known: what came back, otherwise what went out.
      const back = w.inPcs > 0 && w.inKgs > 0;
      const expected = expectedKg(back ? w.inPcs : w.outPcs, w.weightGrams);
      const kgs = back ? w.inKgs : w.outKgs;
      if (expected === null || kgs === null) return '—';
      const gap = Number((kgs - expected).toFixed(3));
      return gap ? `${gap > 0 ? '+' : ''}${formatNumber(gap)} kg` : 'None';
    },
    className: 'text-right tabular-nums',
    hideBelow: 'lg',
  },
  { key: 'state', header: 'Status', cell: (w) => <StatePill badge={jobworkBadge(w)} /> },
];

export const JobworkTable = ({ rows }: { rows: Jobwork[] }) => (
  <DataTable caption="Jobwork challans" columns={JOBWORK_COLUMNS} rows={rows} rowKey={(w) => w.id} />
);
