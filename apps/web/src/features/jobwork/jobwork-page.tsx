import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, PackageCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { expectedKg, type Jobwork } from '@abvigor/shared';
import { AttachmentLinks } from '../../components/common/attachments';
import { ListPage } from '../../components/common/list-page';
import { Facts } from '../../components/common/more-details';
import { Button } from '../../components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogHeader } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { byName, useLookups, useRecord } from '../../lib/erp';
import { JOBWORK_ROWS, exportJobwork } from '../../lib/excel/reports';
import { formatDay, formatNumber, shopToday } from '../../lib/format';
import { cn } from '../../lib/utils';
import { DeleteButton, EditButton } from '../masters/record-actions';
import { InvoiceDialog, JobworkDialog, ReceiveDialog } from './jobwork-dialog';
import { JOBWORK_COLUMNS } from './jobwork-table';

type Open = { what: 'edit' | 'receive' | 'invoice' | 'view'; row: Jobwork } | 'new' | null;

export function JobworkPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  // The overview opens a new entry with ?new=1.
  const [open, setOpen] = useState<Open>(params.has('new') && can('jobwork.edit') ? 'new' : null);
  const processors = useLookups().data?.processors;
  const mayEdit = can('jobwork.edit');
  const row = open && open !== 'new' ? open.row : null;
  const what = open && open !== 'new' ? open.what : null;
  const close = () => {
    setOpen(null);
    if (params.has('new')) setParams({}, { replace: true });
  };
  return (
    <>
      <ListPage<Jobwork>
        title="Jobwork"
        description="Material sent to outside processors and what came back"
        path="/jobwork"
        register="jobwork"
        searchPlaceholder="Search challan, processor, part or job"
        actions={
          <>
            <ExportMonth processorId={params.get('processorId') ?? ''} />
            {mayEdit ? (
              <Button size="sm" onClick={() => setOpen('new')}>
                <Plus aria-hidden="true" /> New entry
              </Button>
            ) : null}
          </>
        }
        filters={[
          {
            name: 'state',
            label: 'Status',
            options: [
              { value: '', label: 'All challans' },
              { value: 'pending', label: 'Still outside' },
              { value: 'invoice_pending', label: 'Invoice pending' },
              { value: 'completed', label: 'Received' },
            ],
          },
          {
            name: 'processorId',
            label: 'Processor',
            options: [{ value: '', label: 'All processors' }, ...byName(processors)],
          },
        ]}
        empty={{ title: 'No jobwork yet', description: 'Enter the first challan sent to a processor.' }}
        onRowClick={(w) => setOpen({ what: 'view', row: w })}
        columns={[
          ...JOBWORK_COLUMNS,
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            className: 'text-right',
            cell: (w) => (
              <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                {mayEdit && w.inPcs < w.outPcs ? (
                  <Button variant="outline" size="sm" onClick={() => setOpen({ what: 'receive', row: w })}>
                    <PackageCheck aria-hidden="true" /> Receive
                  </Button>
                ) : null}
                {mayEdit && w.inPcs >= w.outPcs ? (
                  <Button variant="ghost" size="sm" onClick={() => setOpen({ what: 'invoice', row: w })}>
                    {w.invoiceNo ?? (w.invoiceReceived ? 'Invoice received' : 'Add invoice')}
                  </Button>
                ) : null}
                {mayEdit ? <EditButton name={w.challanNo} onClick={() => setOpen({ what: 'edit', row: w })} /> : null}
                {can('jobwork.delete') && !w.inPcs ? (
                  <DeleteButton path={`/jobwork/${w.id}`} name={w.challanNo} what="challan" />
                ) : null}
              </div>
            ),
          },
        ]}
      />
      {open === 'new' || (what === 'edit' && row) ? <JobworkDialog record={row} onClose={close} /> : null}
      {what === 'receive' && row ? <ReceiveDialog record={row} onClose={close} /> : null}
      {what === 'invoice' && row ? <InvoiceDialog record={row} onClose={close} /> : null}
      {what === 'view' && row ? <ViewDialog id={row.id} onClose={close} /> : null}
    </>
  );
}

/** Weight on the challan and how far it is from what the pieces should weigh. */
function weighed(pcs: number, kgs: number | null, grams: number | null) {
  const expected = expectedKg(pcs, grams);
  if (kgs === null) return expected === null ? null : `Should be ${formatNumber(expected)} kg`;
  const gap = expected === null ? 0 : Number((kgs - expected).toFixed(3));
  return (
    <>
      {formatNumber(kgs)} kg
      {expected === null ? null : (
        <span className={cn('block text-xs font-normal', gap ? 'text-warning' : 'text-muted-foreground')}>
          {gap ? `${gap > 0 ? '+' : ''}${gap} kg from ${formatNumber(expected)}` : 'as calculated'}
        </span>
      )}
    </>
  );
}

function ViewDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useAuth();
  const w = useRecord<Jobwork>(`/jobwork/${id}`).data;
  const processors = useLookups().data?.processors;
  if (!w) return null;
  const firm = processors?.find((p) => p.id === w.processorId);
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="lg">
        <DialogHeader
          title={`Challan ${w.challanNo}`}
          description={`${w.processorName} · ${w.process} · ${w.partNo}`}
        />
        <DialogBody className="space-y-3 text-sm">
          <Facts
            items={[
              ['Sent', `${formatNumber(w.outPcs)} pcs on ${formatDay(w.outDate)}`],
              ['Weight out', weighed(w.outPcs, w.outKgs, w.weightGrams)],
              ['Weight per piece', w.weightGrams === null ? null : `${formatNumber(w.weightGrams)} g`],
              ['Back', `${formatNumber(w.inPcs)} pcs`],
              ['Weight in', w.inPcs ? weighed(w.inPcs, w.inKgs || null, w.weightGrams) : null],
              ['Still outside', `${formatNumber(w.outPcs - w.inPcs)} pcs`],
              ['Packing', w.packing],
              ['Expected back', formatDay(w.dueDate)],
              ['Invoice', w.invoiceNo ?? (w.invoiceReceived ? 'Received' : 'Pending')],
              ['Checked by', w.checkedBy],
              ['Entered by', w.enteredBy],
              ...(w.jobNo ? ([['Job card', w.jobNo]] as Array<[string, string]>) : []),
            ]}
          />
          {firm ? (
            <p className="text-muted-foreground">
              {[
                `Processor ${firm.code}`,
                firm.companyName,
                firm.contactPerson,
                firm.mobile,
                firm.gst && `GST ${firm.gst}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
          <AttachmentLinks files={w.attachments} />
          <h3 className="font-semibold">Came back</h3>
          {w.receipts.length ? (
            <ul className="divide-y divide-border">
              {w.receipts.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>
                    {[formatDay(r.date), r.challanNo, `${formatNumber(r.pcs)} pcs`].filter(Boolean).join(' · ')}
                    {r.kgs === null ? '' : ` · ${formatNumber(r.kgs)} kg`}
                    {r.checkedBy ? ` · checked by ${r.checkedBy}` : ''}
                    <AttachmentLinks files={r.attachments} />
                  </span>
                  {can('jobwork.delete') ? (
                    <DeleteButton
                      path={`/jobwork/${w.id}/receipts/${r.id}`}
                      name={r.challanNo ?? formatDay(r.date)}
                      what="inward entry"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nothing yet.</p>
          )}
          {w.remarks ? <p className="text-muted-foreground">{w.remarks}</p> : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/** The company's monthly jobwork sheet in Excel. */
function ExportMonth({ processorId }: { processorId: string }) {
  const [month, setMonth] = useState(shopToday().slice(0, 7));
  const client = useQueryClient();
  const run = useMutation({
    mutationFn: async () => {
      const { data } = await client.fetchQuery({
        queryKey: ['jobwork', 'export', month, processorId],
        queryFn: () => api.get<Jobwork[]>('/jobwork', { month, processorId, pageSize: 500 }),
        staleTime: 0,
      });
      if (!data.length) throw new Error('No material went out in that month');
      if (data.length > JOBWORK_ROWS)
        throw new Error(`The Excel format holds ${JOBWORK_ROWS} challans; this month has more. Choose one processor.`);
      await exportJobwork([...data].reverse(), month);
    },
    onError: (err) => toast.error(err.message),
  });
  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="month"
        aria-label="Month to export"
        className="w-44"
        required
        value={month}
        onChange={(e) => setMonth(e.target.value)}
      />
      <Button variant="outline" size="sm" loading={run.isPending} disabled={!month} onClick={() => run.mutate()}>
        <FileSpreadsheet aria-hidden="true" /> Excel
      </Button>
    </div>
  );
}
