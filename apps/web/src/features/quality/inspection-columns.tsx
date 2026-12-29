import { INSPECTIONS, type InspectionListItem } from '@abvigor/shared';
import type { Column } from '../../components/common/data-table';
import { Stacked, StatePill } from '../../components/common/list-page';
import { QC_BADGE } from '../../lib/erp';
import { formatDay, formatNumber } from '../../lib/format';

export const INSPECTION_COLUMNS: Column<InspectionListItem>[] = [
  {
    key: 'report',
    sort: (r) => r.reportNo,
    header: 'Report',
    cell: (r) => <Stacked top={r.reportNo} sub={INSPECTIONS[r.kind].title} />,
  },
  { key: 'date', sort: (r) => r.date, header: 'Date', cell: (r) => <Stacked top={formatDay(r.date)} sub={r.shift} /> },
  { key: 'part', sort: (r) => r.partNo, header: 'Part', cell: (r) => <Stacked top={r.partNo} sub={r.partName} /> },
  {
    key: 'source',
    sort: (r) => r.machine ?? r.supplierName,
    header: 'Machine / supplier',
    cell: (r) => <Stacked top={r.machine ?? r.supplierName ?? '—'} sub={r.operator} />,
    hideBelow: 'md',
  },
  { key: 'heat', sort: (r) => r.heatNo, header: 'Heat no.', cell: (r) => r.heatNo ?? '—', hideBelow: 'lg' },
  {
    key: 'qty',
    sort: (r) => r.lotQty,
    header: 'Lot',
    cell: (r) => (
      <Stacked
        top={r.lotQty === null ? '—' : formatNumber(r.lotQty)}
        sub={r.acceptedQty === null ? null : `${formatNumber(r.acceptedQty)} passed`}
      />
    ),
    className: 'text-right tabular-nums',
    hideBelow: 'md',
  },
  { key: 'status', sort: (r) => r.status, header: 'Result', cell: (r) => <StatePill badge={QC_BADGE[r.status]} /> },
];
