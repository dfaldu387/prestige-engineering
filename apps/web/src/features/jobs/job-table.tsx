import type { ReactNode } from 'react';
import { STAGE_LABELS, type JobListItem } from '@abvigor/shared';
import { DataTable, type Column } from '../../components/common/data-table';
import { StageDots } from '../../components/common/job-stages';
import { Stacked, StatePill } from '../../components/common/list-page';
import { JOB_BADGE } from '../../lib/erp';
import { formatDay, formatNumber } from '../../lib/format';

export const JOB_COLUMNS: Column<JobListItem>[] = [
  { key: 'job', header: 'Job card', cell: (j) => <Stacked top={j.jobNo} sub={formatDay(j.startDate)} /> },
  { key: 'part', header: 'Part', cell: (j) => <Stacked top={j.partNo} sub={j.partName} /> },
  {
    key: 'buyer',
    header: 'Buyer / PO',
    cell: (j) => <Stacked top={j.customerName ?? 'For stock'} sub={j.poNo} />,
    hideBelow: 'md',
  },
  { key: 'qty', header: 'Quantity', cell: (j) => formatNumber(j.qty), className: 'text-right tabular-nums' },
  { key: 'stages', header: 'Progress', cell: (j) => <StageDots stages={j.stages} />, hideBelow: 'md' },
  {
    key: 'now',
    header: 'Next',
    cell: (j) =>
      j.status === 'open' ? (
        <span className="font-medium">{j.current ? STAGE_LABELS[j.current] : '—'}</span>
      ) : (
        <StatePill badge={JOB_BADGE[j.status]} />
      ),
  },
  {
    key: 'due',
    header: 'Due',
    cell: (j) => (
      <span className={j.late ? 'font-medium text-destructive' : undefined}>
        {formatDay(j.dueDate)}
        {j.late ? ' (late)' : ''}
      </span>
    ),
  },
];

export function JobTable({
  rows,
  onOpen,
  empty,
}: {
  rows: JobListItem[];
  onOpen?: (job: JobListItem) => void;
  empty: ReactNode;
}) {
  return (
    <DataTable
      caption="Job cards"
      columns={JOB_COLUMNS}
      rows={rows}
      rowKey={(j) => j.id}
      onRowClick={onOpen}
      emptyState={empty}
    />
  );
}
