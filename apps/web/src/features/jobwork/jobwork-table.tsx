import { expectedKg, type Jobwork } from '@abvigor/shared';
import { DataTable, type Column } from '../../components/common/data-table';
import { Stacked, StatePill } from '../../components/common/list-page';
import { formatDay, formatNumber, shopToday } from '../../lib/format';

export function jobworkBadge(w: Jobwork): Parameters<typeof StatePill>[0]['badge'] {
  if (w.inPcs >= w.outPcs) return w.invoiceReceived ? ['success', 'Completed'] : ['primary', 'Invoice pending'];
  if (w.dueDate && w.dueDate < shopToday()) return ['danger', 'Overdue'];
  return ['warning', w.inPcs ? 'Part received' : 'Outside'];
}

/** Compared once the weight is known: what came back, otherwise what went out. */
function weightGap(w: Jobwork): number | null {
  const back = w.inPcs > 0 && w.inKgs > 0;
  const expected = expectedKg(back ? w.inPcs : w.outPcs, w.weightGrams);
  const kgs = back ? w.inKgs : w.outKgs;
  return expected === null || kgs === null ? null : Number((kgs - expected).toFixed(3));
}

export const JOBWORK_COLUMNS: Column<Jobwork>[] = [
  {
    key: 'challan',
    sort: (w) => w.challanNo,
    header: 'Challan',
    cell: (w) => <Stacked top={w.challanNo} sub={formatDay(w.outDate)} />,
  },
  {
    key: 'processor',
    sort: (w) => w.processorName,
    header: 'Processor',
    cell: (w) => <Stacked top={w.processorName} sub={w.process} />,
  },
  {
    key: 'part',
    sort: (w) => w.partNo,
    header: 'Part',
    cell: (w) => <Stacked top={w.partNo} sub={w.jobNo ?? w.partName} />,
    hideBelow: 'md',
  },
  {
    key: 'out',
    sort: (w) => w.outPcs,
    header: 'Sent',
    cell: (w) => (
      <Stacked top={formatNumber(w.outPcs)} sub={w.outKgs === null ? null : `${formatNumber(w.outKgs)} kg`} />
    ),
    className: 'text-right tabular-nums',
  },
  {
    key: 'in',
    sort: (w) => w.inPcs,
    header: 'Back',
    cell: (w) => <Stacked top={formatNumber(w.inPcs)} sub={w.inKgs ? `${formatNumber(w.inKgs)} kg` : null} />,
    className: 'text-right tabular-nums',
  },
  {
    key: 'balance',
    sort: (w) => w.outPcs - w.inPcs,
    header: 'Balance',
    cell: (w) => formatNumber(w.outPcs - w.inPcs),
    className: 'text-right tabular-nums',
    hideBelow: 'lg',
  },
  {
    key: 'gap',
    sort: weightGap,
    header: 'Weight gap',
    cell: (w) => {
      const gap = weightGap(w);
      if (gap === null) return '—';
      return gap ? `${gap > 0 ? '+' : ''}${formatNumber(gap)} kg` : 'None';
    },
    className: 'text-right tabular-nums',
    hideBelow: 'lg',
  },
  {
    key: 'state',
    sort: (w) => jobworkBadge(w)[1],
    header: 'Status',
    cell: (w) => <StatePill badge={jobworkBadge(w)} />,
  },
];

export const JobworkTable = ({ rows }: { rows: Jobwork[] }) => (
  <DataTable caption="Jobwork challans" columns={JOBWORK_COLUMNS} rows={rows} rowKey={(w) => w.id} />
);
