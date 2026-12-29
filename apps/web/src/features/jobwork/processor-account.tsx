import { useQuery } from '@tanstack/react-query';
import type { Jobwork, JobworkSummary, JobworkTotals, Party } from '@abvigor/shared';
import { DataTable, type Column } from '../../components/common/data-table';
import { Facts } from '../../components/common/more-details';
import { LoadingSkeleton } from '../../components/common/state-views';
import { Dialog, DialogBody, DialogContent, DialogHeader } from '../../components/ui/dialog';
import { api } from '../../lib/api';
import { formatDay, formatNumber } from '../../lib/format';
import { JobworkTable } from './jobwork-table';

export type AccountOf = Party | { id: null; name: string };

const pcsKg = (pcs: number, kgs: number) => `${formatNumber(pcs)} pcs · ${formatNumber(kgs)} kg`;
type Day = JobworkSummary['days'][number];
const amount = (key: string, header: string, value: (t: JobworkTotals) => number): Column<Day> => ({
  key,
  header,
  sort: value,
  cell: (d) => (value(d) ? formatNumber(value(d)) : '—'),
  className: 'text-right tabular-nums',
});
const DAY_COLUMNS: Column<Day>[] = [
  { key: 'date', sort: (d) => d.date, header: 'Date', cell: (d) => formatDay(d.date) },
  amount('challans', 'Challans out', (d) => d.challans),
  amount('outPcs', 'Out pcs', (d) => d.outPcs),
  amount('outKgs', 'Out kg', (d) => d.outKgs),
  amount('inPcs', 'In pcs', (d) => d.inPcs),
  amount('inKgs', 'In kg', (d) => d.inKgs),
];

/** What a processor received and returned: totals, day by day and every challan. */
export function ProcessorAccount({ of, onClose }: { of: AccountOf; onClose: () => void }) {
  const processorId = of.id ?? '';
  const query = useQuery({
    queryKey: ['jobwork', 'account', processorId],
    queryFn: async () => {
      const [summary, challans] = await Promise.all([
        api.get<JobworkSummary>('/jobwork/summary', { processorId }),
        processorId ? api.get<Jobwork[]>('/jobwork', { processorId, pageSize: 100 }) : null,
      ]);
      return { ...summary.data, list: challans?.data ?? [] };
    },
  });
  const s = query.data;
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="xl">
        <DialogHeader
          title={of.name}
          description={
            of.id
              ? [of.companyName, of.contactPerson, of.mobile, of.gst && `GST ${of.gst}`, of.city]
                  .filter(Boolean)
                  .join(' · ')
              : 'Material sent out and received, day by day'
          }
        />
        <DialogBody className="space-y-4">
          {query.isError ? (
            <p className="text-sm text-destructive">{query.error.message}</p>
          ) : !s ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <>
              <Facts
                items={[
                  ['Challans', formatNumber(s.challans)],
                  ['Sent out', pcsKg(s.outPcs, s.outKgs)],
                  ['Came back', pcsKg(s.inPcs, s.inKgs)],
                  ['Balance', pcsKg(s.outPcs - s.inPcs, Number((s.outKgs - s.inKgs).toFixed(3)))],
                ]}
              />
              <section>
                <h3 className="mb-1 text-sm font-semibold">Day by day</h3>
                <DataTable
                  caption="Jobwork by day"
                  columns={DAY_COLUMNS}
                  rows={s.days}
                  rowKey={(d) => d.date}
                  emptyState={<p className="p-4 text-sm text-muted-foreground">No jobwork yet.</p>}
                />
              </section>
              {s.list.length ? (
                <section>
                  <h3 className="mb-1 text-sm font-semibold">Challans{s.list.length === 100 ? ' (latest 100)' : ''}</h3>
                  <JobworkTable rows={s.list} />
                </section>
              ) : null}
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
