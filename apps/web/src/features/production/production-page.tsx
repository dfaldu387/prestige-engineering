import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { FileUp, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { productionBand, type ProductionListItem } from '@abvigor/shared';
import { PdfButton } from '../../components/common/pdf-button';
import { ListPage, Stacked } from '../../components/common/list-page';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { readProduction, weekday } from '../../lib/excel/production';
import { formatDay, formatNumber } from '../../lib/format';
import { cn } from '../../lib/utils';
import { BAND, percent } from './production-sheet';

export function ProductionPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const form = <PdfButton to="/print/cnc-form" label="Blank F PD 04 form" />;
  const actions = can('production.edit') ? (
    <>
      {form}
      <ImportButton />
      <Button size="sm" onClick={() => navigate('/production/new')}>
        <Plus aria-hidden="true" /> New report
      </Button>
    </>
  ) : (
    form
  );
  return (
    <ListPage<ProductionListItem>
      title="Production report"
      description="Daily production master report of the CNC machines"
      path="/production"
      register="production"
      actions={actions}
      searchPlaceholder="Search date, operator, machine or item"
      empty={{
        title: 'No production reports yet',
        description: 'Type one in, or import the daily Excel report.',
      }}
      onRowClick={(p) => navigate(`/production/${p.id}`)}
      columns={[
        {
          key: 'date',
          sort: true,
          header: 'Date',
          cell: (p) => <Stacked top={formatDay(p.date)} sub={weekday(p.date)} />,
        },
        { key: 'runs', sort: true, header: 'Machine runs', cell: (p) => p.runs, className: 'text-right tabular-nums' },
        {
          key: 'hours',
          sort: true,
          header: 'Machine hours',
          cell: (p) => p.hours.toFixed(2),
          className: 'text-right tabular-nums',
          hideBelow: 'md',
        },
        {
          key: 'ot',
          sort: true,
          header: 'OT hours',
          cell: (p) => p.otHours.toFixed(2),
          className: 'text-right tabular-nums',
          hideBelow: 'md',
        },
        {
          key: 'actual',
          sort: true,
          header: 'Actual production',
          cell: (p) => formatNumber(p.actual),
          className: 'text-right tabular-nums',
        },
        {
          key: 'target',
          sort: true,
          header: '100% production',
          cell: (p) => formatNumber(Math.round(p.target)),
          className: 'text-right tabular-nums',
        },
        {
          key: 'rate',
          sort: true,
          header: 'Production in %',
          cell: (p) => (
            <span className={cn('rounded px-1.5 py-0.5 font-medium', BAND[productionBand(p.actual / p.target)])}>
              {percent(p.actual / p.target)}
            </span>
          ),
          className: 'text-right tabular-nums',
        },
        { key: 'low', sort: true, header: 'Runs under 90%', cell: (p) => p.low, className: 'text-right tabular-nums' },
      ]}
    />
  );
}

/** Reads the shop's Excel report into a new entry form, where it is checked before it is saved. */
function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const read = useMutation({
    mutationFn: async (file: File) => readProduction(await file.arrayBuffer()),
    onSuccess: (draft) => navigate('/production/new', { state: { draft } }),
    onError: (err) => toast.error(err.message),
  });
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="hidden"
        aria-label="Excel production report"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) read.mutate(file);
        }}
      />
      <Button variant="outline" size="sm" loading={read.isPending} onClick={() => input.current?.click()}>
        <FileUp aria-hidden="true" /> Import Excel
      </Button>
    </>
  );
}
