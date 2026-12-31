import { useEffect, type ReactNode } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  expectedKg,
  jobworkLeft,
  jobworkInvoiceSchema,
  jobworkReceiptSchema,
  jobworkSchema,
  type Attachment,
  type JobListItem,
  type Jobwork,
} from '@abvigor/shared';
import { AttachmentsField } from '../../components/common/attachments';
import { FormLoadError } from '../../components/common/master-help';
import { FieldGrid, RecordDialog } from '../../components/common/record-dialog';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { byName, partOptions, plain, useLookups, useOpenJobs, withSaved } from '../../lib/erp';
import { formatDay, formatNumber, shopToday } from '../../lib/format';

/** Compares the weight typed in with what the pieces should weigh. */
export function weightNote(pcs: unknown, kgs: unknown, grams: number | null | undefined): string | undefined {
  const expected = expectedKg(Number(pcs) || null, grams ?? null);
  if (expected === null) return undefined;
  const typed = Number(kgs);
  const gap = kgs === '' || kgs === undefined || !Number.isFinite(typed) ? null : typed - expected;
  return `Should be about ${formatNumber(expected)} kg${gap ? ` (${gap > 0 ? '+' : ''}${gap.toFixed(3)} kg)` : ''}`;
}

const YES_NO = plain(['NO', 'YES']);

export function JobworkDialog({
  record,
  job,
  onClose,
}: {
  record: Jobwork | null;
  job?: JobListItem;
  onClose: () => void;
}) {
  const { can, admin } = useAuth();
  const lookups = useLookups();
  const jobs = useOpenJobs(can('jobs.view'));
  const failed = lookups.error ?? jobs.error;
  if (failed || !lookups.data || jobs.isLoading)
    return failed ? (
      <FormLoadError
        error={failed}
        onRetry={() => void Promise.all([lookups.refetch(), jobs.refetch()])}
        onClose={onClose}
      />
    ) : null;
  const { parts, processors, processes } = lookups.data;
  // One inward entry is corrected here; with several, the fields add the next one.
  const receipts = record?.receipts ?? [];
  const only = receipts.length === 1 ? receipts[0]! : null;
  const others = only ? { pcs: 0, kgs: 0 } : { pcs: record?.inPcs ?? 0, kgs: record?.inKgs ?? 0 };
  return (
    <RecordDialog
      title={record ? `Edit challan ${record.challanNo}` : 'Jobwork movement'}
      description="Fill the inward part now, or later when the goods come back."
      submitLabel="Save record"
      size="xl"
      schema={jobworkSchema}
      defaults={
        record
          ? {
              ...record,
              outPcs: record.outPcs || null,
              invoiceReceived: record.invoiceReceived ? 'YES' : 'NO',
              receiptId: only?.id,
              inDate: only?.date,
              inChallanNo: only?.challanNo,
              inPcs: only?.pcs || null,
              inKgs: only?.kgs,
            }
          : {
              outDate: shopToday(),
              jobId: job?.id,
              partId: job?.partId,
              outPcs: job?.qty,
              process: parts.find((p) => p.id === job?.partId)?.processes[0],
              checkedBy: admin?.fullName,
              enteredBy: admin?.fullName,
              invoiceReceived: 'NO',
              attachments: [],
            }
      }
      onClose={onClose}
      onSave={async (input) => {
        await (record ? api.put(`/jobwork/${record.id}`, input) : api.post('/jobwork', input));
        toast.success('Jobwork saved');
      }}
    >
      {(form) => {
        const jobId = String(form.watch('jobId') ?? '');
        const partId = String(form.watch('partId') ?? '');
        const part = parts.find((p) => p.id === partId);
        const jobOptions = withSaved(
          (jobs.data ?? [])
            .filter((j) => j.stages.some((s) => s.stage === 'jobwork'))
            .map((j) => ({ value: j.id, label: `${j.jobNo} · ${j.partNo}` })),
          record?.jobId ?? job?.id,
          record?.jobNo ?? job?.jobNo,
        );
        const linked = jobs.data?.find((j) => j.id === jobId);
        const usual = part?.processes ?? [];
        const names = [...usual, ...processes.map((p) => p.name).filter((n) => !usual.includes(n))];
        const firm = processors.find((p) => p.id === String(form.watch('processorId') ?? ''));
        const grams = record && record.partId === partId ? record.weightGrams : (part?.weightGrams ?? null);
        return (
          <div className="space-y-4">
            <FollowJob form={form} partId={linked?.partId} />
            <FieldGrid
              form={form}
              fields={[
                {
                  name: 'processorId',
                  label: 'Processor name',
                  type: 'select',
                  placeholder: 'Select active processor',
                  master: 'processors',
                  options: withSaved(byName(processors), record?.processorId, record?.processorName),
                  required: true,
                  wide: true,
                },
                ...(can('jobs.view') || record?.jobId
                  ? [
                      {
                        name: 'jobId',
                        label: 'Job card',
                        type: 'select' as const,
                        placeholder: 'None',
                        options: jobOptions,
                        wide: true,
                      },
                    ]
                  : []),
              ]}
            />
            <Strip
              items={[
                ['Processor ID', firm?.code],
                ['Processor firm', firm?.companyName],
                ['Part name', part?.name ?? (record?.partId === partId ? record.partName : null)],
              ]}
            />
            <Section title="Outward">
              <FieldGrid
                form={form}
                fields={[
                  { name: 'outDate', label: 'Outward date', type: 'date', required: true },
                  { name: 'challanNo', label: 'Outward challan no.', hint: 'Left blank, it gets our own number' },
                  {
                    name: 'partId',
                    label: 'Part no. and name',
                    type: 'select',
                    placeholder: 'Select part',
                    master: 'parts',
                    options: withSaved(
                      partOptions(parts),
                      record?.partId ?? job?.partId,
                      record?.partNo ?? job?.partNo,
                    ),
                    required: true,
                    wide: true,
                  },
                  {
                    name: 'process',
                    label: 'Process',
                    type: 'select',
                    placeholder: 'Select process',
                    master: 'processes',
                    options: withSaved(plain(names), record?.process, record?.process),
                    required: true,
                  },
                  { name: 'outPcs', label: 'Outward pieces', type: 'number', hint: 'Leave blank if only weighed' },
                  { name: 'outKgs', label: 'Outward actual weight (kg)', type: 'number', step: 'any' },
                  { name: 'packing', label: 'Bag / crates / box' },
                  { name: 'dueDate', label: 'Expected back', type: 'date' },
                ]}
              />
            </Section>
            <Section title={receipts.length > 1 ? 'Inward: add another entry' : 'Inward'}>
              {receipts.length > 1 ? (
                <p className="mb-2 text-sm text-muted-foreground">
                  Already back: {receipts.map((r) => `${formatDay(r.date)}, ${pcsOrKg(r)}`).join('; ')}
                </p>
              ) : null}
              <FieldGrid
                form={form}
                fields={[
                  { name: 'inDate', label: 'Inward date', type: 'date' },
                  { name: 'inChallanNo', label: 'Inward challan no.' },
                  { name: 'inPcs', label: 'Inward pieces', type: 'number' },
                  { name: 'inKgs', label: 'Inward actual weight (kg)', type: 'number', step: 'any' },
                ]}
              />
            </Section>
            <Weights
              grams={grams}
              out={[form.watch('outPcs'), form.watch('outKgs')]}
              back={[form.watch('inPcs'), form.watch('inKgs')]}
              others={others}
            />
            <FieldGrid
              form={form}
              fields={[
                { name: 'invoiceReceived', label: 'Invoice received', type: 'select', options: YES_NO },
                { name: 'invoiceNo', label: 'Invoice number' },
                { name: 'checkedBy', label: 'Checked by' },
                { name: 'enteredBy', label: 'Entered by' },
                { name: 'remarks', label: 'Remarks', type: 'textarea' },
              ]}
            />
            <AttachmentsField
              label="Challan image / PDF"
              module="jobwork"
              value={(form.watch('attachments') as Attachment[] | undefined) ?? []}
              onChange={(v) => form.setValue('attachments', v)}
            />
          </div>
        );
      }}
    </RecordDialog>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Strip({ items }: { items: Array<[label: string, value: string | null | undefined]> }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-muted-foreground">{label}:</dt>
          <dd className="font-medium tabular-nums">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

type Typed = [pcs: unknown, kgs: unknown];

/** Calculated weights, their difference from the scale, and what is still with the processor. */
function Weights({
  grams,
  out,
  back,
  others,
}: {
  grams: number | null;
  out: Typed;
  back: Typed;
  others: { pcs: number; kgs: number };
}) {
  const kg = (n: number | null) => (n === null ? null : `${formatNumber(Number(n.toFixed(3)))} kg`);
  const calc = ([pcs]: Typed) => expectedKg(Number(pcs) || null, grams);
  const gap = (side: Typed) => {
    const expected = calc(side);
    return expected === null || !Number(side[1]) ? null : Number(side[1]) - expected;
  };
  const pcs = (Number(out[0]) || 0) - others.pcs - (Number(back[0]) || 0);
  const kgs = Number(out[1]) ? Number(out[1]) - others.kgs - (Number(back[1]) || 0) : null;
  return (
    <div className="space-y-2">
      <Strip
        items={[
          ['Weight / piece', grams === null ? null : `${formatNumber(grams)} g`],
          ['Outward calculated', kg(calc(out))],
          ['Outward difference', kg(gap(out))],
          ['Inward calculated', kg(calc(back))],
          ['Inward difference', kg(gap(back))],
        ]}
      />
      <Strip
        items={[
          ['Balance pieces', Number(out[0]) ? `${formatNumber(pcs)} pcs` : null],
          ['Balance weight', kg(kgs)],
        ]}
      />
    </div>
  );
}

/** The job decides the part, so the two can never disagree. */
function FollowJob({ form, partId }: { form: UseFormReturn<FieldValues>; partId: string | undefined }) {
  useEffect(() => {
    if (partId) form.setValue('partId', partId);
  }, [form, partId]);
  return null;
}

/** A quantity in pieces, or in kilograms when the goods were not counted. */
export const pcsOrKg = (q: { pcs: number; kgs: number | null }) =>
  q.pcs || q.kgs === null ? `${formatNumber(q.pcs)} pcs` : `${formatNumber(q.kgs)} kg`;

export function ReceiveDialog({ record, onClose }: { record: Jobwork; onClose: () => void }) {
  const { admin } = useAuth();
  const { left, unit } = jobworkLeft(record);
  const counted = unit === 'pcs';
  return (
    <RecordDialog
      title={`Receive challan ${record.challanNo}`}
      description={`${formatNumber(left)} of ${formatNumber(counted ? record.outPcs : (record.outKgs ?? 0))} ${unit} are with ${record.processorName}. Part returns are fine.`}
      submitLabel="Receive"
      schema={jobworkReceiptSchema}
      defaults={{ date: shopToday(), [counted ? 'pcs' : 'kgs']: left, checkedBy: admin?.fullName, attachments: [] }}
      onClose={onClose}
      onSave={async (input) => {
        await api.post(`/jobwork/${record.id}/receipts`, input);
        toast.success('Received');
      }}
    >
      {(form) => (
        <div className="space-y-3">
          <FieldGrid
            form={form}
            fields={[
              { name: 'challanNo', label: 'Inward challan no.', wide: true },
              { name: 'date', label: 'In date', type: 'date', required: true, wide: true },
              ...(counted
                ? [{ name: 'pcs', label: 'Pieces', type: 'number' as const, required: true, wide: true }]
                : []),
              {
                name: 'kgs',
                label: 'Weight (kg)',
                type: 'number',
                step: 'any',
                required: !counted,
                hint: weightNote(form.watch('pcs'), form.watch('kgs'), record.weightGrams),
                wide: true,
              },
              { name: 'checkedBy', label: 'Checked by', wide: true },
            ]}
          />
          <AttachmentsField
            label="Challan copy"
            module="jobwork"
            value={(form.watch('attachments') as Attachment[] | undefined) ?? []}
            onChange={(v) => form.setValue('attachments', v)}
          />
        </div>
      )}
    </RecordDialog>
  );
}

export function InvoiceDialog({ record, onClose }: { record: Jobwork; onClose: () => void }) {
  return (
    <RecordDialog
      title={`Processor’s invoice for ${record.challanNo}`}
      submitLabel="Save"
      size="sm"
      schema={jobworkInvoiceSchema}
      defaults={{ invoiceReceived: 'YES', invoiceNo: record.invoiceNo }}
      onClose={onClose}
      onSave={async (input) => {
        await api.patch(`/jobwork/${record.id}/invoice`, input);
        toast.success('Saved');
      }}
    >
      {(form) => (
        <FieldGrid
          form={form}
          fields={[
            { name: 'invoiceReceived', label: 'Invoice received', type: 'select', options: YES_NO, wide: true },
            { name: 'invoiceNo', label: 'Invoice number', wide: true },
          ]}
        />
      )}
    </RecordDialog>
  );
}
