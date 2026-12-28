import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  dispatchEditSchema,
  dispatchSchema,
  type Attachment,
  type Dispatch,
  type JobListItem,
  type Lookups,
} from '@abvigor/shared';
import { AttachmentsField, uploadFile } from '../../components/common/attachments';
import { FieldGrid, RecordDialog } from '../../components/common/record-dialog';
import { ScanBox } from '../../components/common/scan-box';
import { api } from '../../lib/api';
import { useLookups } from '../../lib/erp';
import { formatNumber, shopToday } from '../../lib/format';

type Form = UseFormReturn<FieldValues>;
const filesOf = (form: Form) => (form.watch('attachments') as Attachment[] | undefined) ?? [];

/** Reads our own sales invoice: number, date and pieces. The file is attached to the dispatch. */
function InvoiceScan({ form, part, ready }: { form: Form; part?: Lookups['parts'][number]; ready?: number }) {
  return (
    <ScanBox
      label="Scan sales invoice"
      read={async (file, onProgress) => {
        const { parseInvoice, readDocument } = await import('../../lib/scan');
        const found = parseInvoice(await readDocument(file, onProgress), part);
        if (found.invoiceNo) form.setValue('invoiceNo', found.invoiceNo);
        if (found.date && found.date <= shopToday()) form.setValue('date', found.date);
        const fits = ready !== undefined && found.qty !== null && found.qty <= ready;
        if (fits) form.setValue('qty', String(found.qty));
        onProgress('Attaching the file');
        const attached = await uploadFile('dispatch', file);
        form.setValue('attachments', [
          ...((form.getValues('attachments') as Attachment[] | undefined) ?? []),
          attached,
        ]);
        if (!found.invoiceNo)
          return 'The file is attached, but the invoice number could not be read. Please type it in.';
        const over = ready !== undefined && found.qty !== null && !fits;
        return `Read invoice ${found.invoiceNo}${over ? `. It says ${formatNumber(found.qty!)} pcs, but only ${formatNumber(ready)} are ready` : ''}. Check everything before saving.`;
      }}
    />
  );
}

const InvoiceFiles = ({ form }: { form: Form }) => (
  <AttachmentsField
    label="Sales invoice copy"
    module="dispatch"
    value={filesOf(form)}
    onChange={(v) => form.setValue('attachments', v)}
  />
);

const LAST_FIELDS = [
  { name: 'invoiceNo', label: 'Sales invoice no.', required: true, wide: true },
  { name: 'vehicleNo', label: 'Vehicle no.', wide: true },
  { name: 'remarks', label: 'Remarks', type: 'textarea' as const },
];

export function DispatchDialog({ job, onClose }: { job: JobListItem; onClose: () => void }) {
  const part = useLookups().data?.parts.find((p) => p.id === job.partId);
  const ready = job.accepted - job.dispatched;
  return (
    <RecordDialog
      title={`Dispatch ${job.partNo}`}
      description={`${formatNumber(ready)} pcs passed final inspection and are ready · ${job.jobNo}${job.poNo ? ` · PO ${job.poNo}` : ''}`}
      submitLabel="Dispatch"
      schema={dispatchSchema}
      defaults={{ jobId: job.id, date: shopToday(), qty: ready, attachments: [] }}
      onClose={onClose}
      onSave={async (input) => {
        await api.post('/dispatches', input);
        toast.success('Dispatch recorded');
      }}
    >
      {(form) => (
        <div className="space-y-3">
          <InvoiceScan form={form} part={part} ready={ready} />
          <FieldGrid
            form={form}
            fields={[
              { name: 'qty', label: 'Pieces', type: 'number', required: true, wide: true },
              { name: 'date', label: 'Date', type: 'date', required: true, wide: true },
              ...LAST_FIELDS,
            ]}
          />
          <InvoiceFiles form={form} />
        </div>
      )}
    </RecordDialog>
  );
}

/** Corrects the papers of a dispatch. For another quantity it is deleted and entered again. */
export function DispatchEditDialog({ record, onClose }: { record: Dispatch; onClose: () => void }) {
  return (
    <RecordDialog
      title={`Edit dispatch ${record.invoiceNo}`}
      description={`${formatNumber(record.qty)} pcs of ${record.partNo}. To change the quantity, delete it and dispatch again.`}
      submitLabel="Save"
      schema={dispatchEditSchema}
      defaults={record}
      onClose={onClose}
      onSave={async (input) => {
        await api.put(`/dispatches/${record.id}`, input);
        toast.success('Saved');
      }}
    >
      {(form) => (
        <div className="space-y-3">
          <FieldGrid
            form={form}
            fields={[{ name: 'date', label: 'Date', type: 'date', required: true, wide: true }, ...LAST_FIELDS]}
          />
          <InvoiceFiles form={form} />
        </div>
      )}
    </RecordDialog>
  );
}
