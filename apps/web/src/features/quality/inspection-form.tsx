import { useState } from 'react';
import { useFieldArray, useForm, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  INSPECTION_STATUSES,
  MAX_ROWS,
  PIPE_CHECKS,
  READING_COLUMNS,
  inspectionSchema,
  instrumentUsable,
  judge,
  rowResult,
  type Inspection,
  type InspectionKind,
  type InspectionRow,
  type Job,
  type JobListItem,
  type Lookups,
  type SpecRow,
} from '@abvigor/shared';
import { MoreDetails } from '../../components/common/more-details';
import { noneYet } from '../../components/common/master-help';
import { FieldGrid, errorAt, formValues, type FieldDef } from '../../components/common/record-dialog';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { ApiError, api, applyFieldIssues } from '../../lib/api';
import { QC_BADGE, byName, machineOptions, partOptions, plain, withSaved } from '../../lib/erp';
import { formatDay, formatNumber, shopTime, shopToday } from '../../lib/format';
import { cn } from '../../lib/utils';
import { partyField } from '../masters/party-field';
import { PartReference } from './part-reference';

type Form = UseFormReturn<FieldValues>;

const blankRow = (kind: InspectionKind, spec: Partial<SpecRow> = {}) => ({
  parameter: '',
  spec: '',
  min: null,
  max: null,
  instrumentId: null,
  instrument: '',
  ...spec,
  readings: READING_COLUMNS[kind].map(() => ''),
  times: READING_COLUMNS[kind].map(() => ''),
  result: '',
});

/** The lines a new report starts with: from the part's specification, or the lines printed on the form. */
function startRows(kind: InspectionKind, part: Lookups['parts'][number] | undefined) {
  if (kind === 'pipe')
    return PIPE_CHECKS.map(([, parameter, spec, instrument]) => blankRow(kind, { parameter, spec, instrument }));
  const specs =
    kind === 'setup'
      ? part?.setupSpecs
      : kind === 'finalqc'
        ? part?.finalSpecs.length
          ? part.finalSpecs
          : part?.setupSpecs
        : [];
  if (specs?.length) return specs.slice(0, MAX_ROWS[kind]).map((s) => blankRow(kind, s));
  if (kind === 'cutting')
    return ['TL (Total Length)', 'OD / HEX / SQUARE'].map((parameter) => blankRow(kind, { parameter }));
  return [blankRow(kind), blankRow(kind)];
}

/** Every pipe check is shown, although the ones left blank are not stored. */
function savedRows(report: Inspection) {
  if (report.kind !== 'pipe')
    return report.rows.map((r) => ({ ...r, times: READING_COLUMNS[report.kind].map((_, i) => r.times?.[i] ?? '') }));
  return startRows('pipe', undefined).map((row) => report.rows.find((r) => r.parameter === row.parameter) ?? row);
}

export function InspectionForm({
  kind,
  report,
  job,
  openJobs,
  lookups,
  readOnly,
  onCancel,
  onSaved,
}: {
  kind: InspectionKind;
  report: Inspection | null;
  job: Job | null;
  openJobs: JobListItem[];
  lookups: Lookups;
  readOnly: boolean;
  onCancel: () => void;
  onSaved: (report: Inspection) => void;
}) {
  const { admin, can } = useAuth();
  const client = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const partOf = (id: string | null | undefined) => lookups.parts.find((p) => p.id === id);
  /** Printed on the report. Filled from the part, but a lot can differ, so each can be typed over. */
  const printed = (p: Lookups['parts'][number] | undefined, buyer?: string | null) => ({
    grade: p?.grade ?? '',
    ...(kind === 'finalqc' || kind === 'pipe' ? { customer: buyer ?? p?.customerName ?? '' } : {}),
    ...(kind === 'finalqc' ? { drawingNo: p?.drawingNo ?? '' } : {}),
  });
  const toPass = (j: JobListItem) => Math.max(j.qty - j.accepted, 0) || j.qty;
  const form = useForm<FieldValues>({
    resolver: zodResolver(inspectionSchema as never) as never,
    defaultValues: formValues(
      report
        ? {
            ...report,
            rows: savedRows(report),
            details: {
              grade: report.grade ?? '',
              ...(kind === 'finalqc' || kind === 'pipe' ? { customer: report.customerName ?? '' } : {}),
              ...(kind === 'finalqc' ? { drawingNo: report.drawingNo ?? '' } : {}),
              ...report.details,
            },
          }
        : {
            kind,
            date: shopToday(),
            jobId: job?.id,
            partId: job?.partId,
            heatNo: job?.heatNo,
            lotQty: job && kind !== 'receiving' ? toPass(job) : null,
            acceptedQty: job && kind === 'finalqc' ? toPass(job) : null,
            shift: 'Day',
            status: 'accepted',
            inspectedBy: admin?.fullName,
            details: printed(partOf(job?.partId), job?.customerName),
            rows: startRows(
              kind,
              lookups.parts.find((p) => p.id === job?.partId),
            ),
          },
    ),
  });

  const untouched = () =>
    !(form.getValues('rows') as InspectionRow[]).some((r) => r.readings.some(Boolean) || r.result);
  const choosePart = (partId: string) => {
    form.setValue('partId', partId);
    for (const [key, value] of Object.entries(printed(partOf(partId)))) form.setValue(`details.${key}`, value);
    if (!report && untouched())
      form.setValue(
        'rows',
        formValues({
          rows: startRows(
            kind,
            lookups.parts.find((p) => p.id === partId),
          ),
        }).rows,
      );
  };
  const chooseJob = (jobId: string) => {
    form.setValue('jobId', jobId);
    const j = openJobs.find((x) => x.id === jobId);
    if (!j) return;
    if (form.getValues('partId') !== j.partId) choosePart(j.partId);
    if (kind === 'pipe' && j.customerName) form.setValue('details.customer', j.customerName);
    if (kind === 'finalqc') {
      if (j.customerName) form.setValue('details.customer', j.customerName);
      form.setValue('lotQty', String(toPass(j)));
      form.setValue('acceptedQty', String(toPass(j)));
    }
  };

  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { data } = await (report
        ? api.put<Inspection>(`/inspections/${report.id}`, values)
        : api.post<Inspection>('/inspections', values));
      toast.success(`Report ${data.reportNo} saved`);
      await client.invalidateQueries();
      onSaved(data);
    } catch (err) {
      if (err instanceof ApiError) applyFieldIssues(err.details, form.setError as never);
      setFormError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    }
  });

  const rows = (form.watch('rows') as InspectionRow[] | undefined) ?? [];
  const failed = rows.map(asRow).filter((r) => r.parameter && rowResult(r) === 'NG');
  const linkable = openJobs.filter((j) => kind === 'receiving' || j.stages.some((s) => s.stage === kind));
  const part = partOf(String(form.watch('partId') ?? ''));
  const linked = openJobs.find((j) => j.id === form.watch('jobId'));
  const same = report?.partId === form.watch('partId') ? report : null;
  const po = same?.jobId === form.watch('jobId') ? same?.poNo : (linked?.poNo ?? job?.poNo);
  const rowError = errorAt(form.formState.errors, 'rows.root') ?? errorAt(form.formState.errors, 'rows');

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <fieldset disabled={readOnly || form.formState.isSubmitting} className="min-w-0 space-y-3">
        <Card className="p-4">
          <FieldGrid
            form={form}
            fields={headFields({
              form,
              withJobs: can('jobs.view') || Boolean(report?.jobId),
              kind,
              report,
              lookups,
              jobOptions: withSaved(
                linkable.map((j) => ({ value: j.id, label: `${j.jobNo} · ${j.partNo} · ${formatNumber(j.qty)} pcs` })),
                report?.jobId ?? job?.id,
                report?.jobNo ?? job?.jobNo,
              ),
              onJob: chooseJob,
              onPart: choosePart,
              withPo: Boolean(po),
            })}
          />
          {part || same ? (
            <PartReference
              part={{
                name: part?.name ?? same!.partName,
                buyer: linked?.customerName ?? part?.customerName ?? same?.customerName ?? null,
                grade: part?.grade ?? same?.grade ?? null,
                drawingNo: part?.drawingNo ?? same?.drawingNo ?? null,
                drawingRev: part?.drawingRev ?? same?.drawingRev ?? null,
                drawings: part?.drawings ?? same?.drawings ?? [],
                po: po ?? null,
              }}
            />
          ) : null}
          {kind === 'pipe' ? (
            <MoreDetails label="Bending, welding and final machines">
              <FieldGrid
                form={form}
                fields={(['bend', 'weld', 'final'] as const).flatMap((k, i): FieldDef[] => {
                  const stage = ['Bending', 'Welding', 'Final'][i]!;
                  return [
                    {
                      name: `details.${k}Machine`,
                      label: `${stage} machine`,
                      suggestions: lookups.machines.map((m) => ({ value: `${m.number} · ${m.name}` })),
                      wide: true,
                    },
                    {
                      name: `details.${k}Operator`,
                      label: `${stage} operator`,
                      suggestions: lookups.employees.map((e) => ({ value: e.name })),
                    },
                    { name: `details.${k}Date`, label: `${stage} date`, type: 'date' },
                  ];
                })}
              />
            </MoreDetails>
          ) : null}
        </Card>

        <Card className="overflow-hidden">
          <Readings form={form} kind={kind} lookups={lookups} readOnly={readOnly} />
        </Card>
        {rowError ? <p className="text-sm font-medium text-destructive">{rowError}</p> : null}

        <Card className="p-4">
          {failed.length ? (
            <p
              role="status"
              className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300"
            >
              Not OK: {failed.map((r) => r.parameter).join(', ')}. The report must be rejected or accepted under
              deviation.
            </p>
          ) : null}
          <FieldGrid form={form} fields={footFields(kind)} />
        </Card>
      </fieldset>
      {readOnly ? null : (
        <div className="sticky bottom-0 mt-3 flex print:hidden flex-wrap items-center justify-end gap-2 border-t border-border bg-background py-3">
          {formError ? (
            <p role="alert" className="mr-auto text-sm font-medium text-destructive">
              {formError}
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            Save report
          </Button>
        </div>
      )}
    </form>
  );
}

function headFields({
  form,
  withJobs,
  kind,
  report,
  lookups,
  jobOptions,
  onJob,
  onPart,
  withPo,
}: {
  form: Form;
  withJobs: boolean;
  kind: InspectionKind;
  report: Inspection | null;
  lookups: Lookups;
  jobOptions: FieldDef['options'];
  onJob: (id: string) => void;
  onPart: (id: string) => void;
  /** The linked order already gives the PO number and date. */
  withPo: boolean;
}): FieldDef[] {
  const jobField: FieldDef = {
    name: 'jobId',
    label: 'Job card',
    type: 'select',
    placeholder: 'Not linked',
    options: jobOptions,
    onChange: onJob,
    wide: true,
  };
  const job = withJobs ? [jobField] : [];
  const part: FieldDef = {
    name: 'partId',
    label: 'Part',
    type: 'select',
    placeholder: 'Select part',
    master: 'parts',
    options: withSaved(partOptions(lookups.parts), report?.partId, report?.partNo),
    onChange: onPart,
    required: true,
    wide: true,
  };
  const date: FieldDef = { name: 'date', label: 'Date', type: 'date', required: true };
  const heat: FieldDef = { name: 'heatNo', label: 'Heat no.' };
  const grade: FieldDef = { name: 'details.grade', label: 'Material grade' };
  const machine: FieldDef = {
    name: 'machineId',
    label: 'Machine',
    type: 'select',
    placeholder: 'Select machine',
    master: 'machines',
    options: withSaved(machineOptions(lookups.machines), report?.machineId, report?.machine),
    required: true,
  };
  const operator: FieldDef = {
    name: 'employeeId',
    label: 'Operator',
    type: 'select',
    placeholder: 'Select operator',
    master: 'employees',
    options: withSaved(byName(lookups.employees), report?.employeeId, report?.operator),
    required: true,
  };
  const shift: FieldDef = { name: 'shift', label: 'Shift', type: 'select', options: plain(['Day', 'Night']) };
  switch (kind) {
    case 'receiving':
      return [
        partyField(
          form,
          'supplier',
          lookups.suppliers,
          { id: report?.supplierId, name: report?.supplierName },
          { name: 'supplierId', label: 'Supplier', required: true, wide: true },
        ),
        part,
        date,
        { name: 'lotQty', label: 'Lot quantity', type: 'number', required: true },
        heat,
        grade,
      ];
    case 'cutting':
      return [...job, part, machine, operator, date, grade];
    case 'setup':
      return [...job, part, machine, operator, date, shift];
    case 'pipe':
      return [...job, part, machine, { name: 'details.customer', label: 'Customer', wide: true }, date, shift];
    case 'finalqc':
      return [
        ...job,
        part,
        date,
        heat,
        { name: 'lotQty', label: 'Lot quantity', type: 'number', required: true },
        { name: 'acceptedQty', label: 'Accepted quantity', type: 'number' },
        { name: 'details.invoiceDate', label: 'Invoice date', type: 'date' },
        { name: 'details.customer', label: 'Customer name', wide: true },
        ...(withPo ? [] : [{ name: 'details.po', label: 'PO no. & date', wide: true }]),
        { name: 'details.drawingNo', label: 'Customer drawing no.' },
        grade,
      ];
  }
}

const footFields = (kind: InspectionKind): FieldDef[] => [
  {
    name: 'status',
    label: kind === 'finalqc' ? 'Conclusion / result' : 'Result',
    type: 'select',
    options: INSPECTION_STATUSES.map((s) => ({ value: s, label: QC_BADGE[s][1] })),
    required: true,
  },
  { name: 'inspectedBy', label: kind === 'receiving' ? 'Prepared by' : 'Inspected by' },
  {
    name: 'approvedBy',
    label: {
      receiving: 'Approved by',
      finalqc: 'Reviewed by',
      pipe: 'Quality engineer',
      cutting: 'Approved by',
      setup: 'Approved by',
    }[kind],
  },
  ...(kind === 'pipe' ? [{ name: 'details.supervisor', label: 'Production supervisor' }] : []),
  ...(kind === 'finalqc' ? [{ name: 'details.customerApproval', label: 'Customer approval' }] : []),
  { name: 'remarks', label: 'Remarks', type: 'textarea' },
];

const number = (v: unknown) =>
  v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
/** Form rows hold typed text; the shared rules expect numbers for the limits. */
const asRow = (r: InspectionRow): InspectionRow => ({ ...r, min: number(r.min), max: number(r.max) });

function Readings({
  form,
  kind,
  lookups,
  readOnly,
}: {
  form: Form;
  kind: InspectionKind;
  lookups: Lookups;
  readOnly: boolean;
}) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'rows', keyName: 'key' });
  const rows = (form.watch('rows') as InspectionRow[] | undefined) ?? [];
  const today = shopToday();
  const fixed = kind === 'pipe';
  const timed = kind === 'setup';
  const columns = READING_COLUMNS[kind];
  const cell =
    'h-8 w-full rounded border border-input bg-card px-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:border-transparent disabled:bg-transparent disabled:px-0.5';
  return (
    <div className="overflow-x-auto">
      {fixed ? (
        <datalist id="pipe-instruments">
          {lookups.instruments
            .filter((x) => instrumentUsable(x, today))
            .map((x) => (
              <option key={x.id} value={`${x.code} ${x.name}`} />
            ))}
        </datalist>
      ) : null}
      <table className="w-full text-sm">
        <caption className="sr-only">Readings</caption>
        <thead className="border-b border-border bg-muted/70 text-left text-xs text-muted-foreground">
          <tr>
            <th className="min-w-44 px-2 py-2 font-semibold">Parameter</th>
            <th className="min-w-28 px-1 font-semibold">Specification</th>
            {fixed ? null : <th className="min-w-32 px-1 font-semibold">Min / max</th>}
            <th className="min-w-36 px-1 font-semibold">Instrument</th>
            {columns.map((c) => (
              <th key={c} className="min-w-16 px-1 text-center font-semibold">
                {c}
              </th>
            ))}
            <th className="min-w-20 px-2 font-semibold">Result</th>
            {fixed || readOnly ? null : <th className="w-8" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {fields.map((f, i) => {
            const row = asRow(rows[i] ?? (f as unknown as InspectionRow));
            const at = (k: string) => `rows.${i}.${k}`;
            const auto = row.readings.some((x) => judge(x, row));
            const result = rowResult(row);
            const name = row.parameter || `Row ${i + 1}`;
            const unread = columns.map((_, k) => errorAt(form.formState.errors, at(`readings.${k}`)));
            const error = [
              ...['parameter', 'min', 'max', 'instrumentId'].map((k) => errorAt(form.formState.errors, at(k))),
              ...unread,
            ].find(Boolean);
            const group = fixed && PIPE_CHECKS[i]![0] !== PIPE_CHECKS[i - 1]?.[0] ? PIPE_CHECKS[i]![0] : null;
            return (
              <tr key={f.key} className={cn(result === 'NG' && 'bg-red-50/70 dark:bg-red-950/20')}>
                <td className="px-2 py-1">
                  {group ? <p className="text-xs font-semibold text-muted-foreground">{group}</p> : null}
                  {fixed ? (
                    <p className="font-medium">
                      {row.parameter} <span className="text-xs text-muted-foreground">{PIPE_CHECKS[i]![4]}</span>
                    </p>
                  ) : (
                    <input
                      className={cn(cell, 'font-medium')}
                      aria-label={`Parameter ${i + 1}`}
                      {...form.register(at('parameter'))}
                    />
                  )}
                  {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                </td>
                <td className="px-1">
                  <input className={cell} aria-label={`${name}: specification`} {...form.register(at('spec'))} />
                </td>
                {fixed ? null : (
                  <td className="px-1">
                    <div className="flex gap-1">
                      <input
                        className={cell}
                        inputMode="decimal"
                        aria-label={`${name}: minimum`}
                        {...form.register(at('min'))}
                      />
                      <input
                        className={cell}
                        inputMode="decimal"
                        aria-label={`${name}: maximum`}
                        {...form.register(at('max'))}
                      />
                    </div>
                  </td>
                )}
                <td className="px-1">
                  {fixed ? (
                    <input
                      className={cell}
                      list="pipe-instruments"
                      aria-label={`${name}: instrument`}
                      {...form.register(at('instrument'), {
                        // A name from the list links the instrument, so its calibration is checked too.
                        onChange: (e: { target: { value: string } }) =>
                          form.setValue(
                            at('instrumentId'),
                            lookups.instruments.find((x) => `${x.code} ${x.name}` === e.target.value.trim())?.id ?? '',
                          ),
                      })}
                    />
                  ) : (
                    <select
                      className={cell}
                      aria-label={`${name}: instrument`}
                      value={row.instrumentId ?? ''}
                      onChange={(e) => {
                        const next = lookups.instruments.find((x) => x.id === e.target.value);
                        form.setValue(at('instrumentId'), e.target.value, { shouldDirty: true });
                        form.setValue(at('instrument'), next ? `${next.code} ${next.name}` : '');
                        form.setValue(at('gauge'), null);
                      }}
                    >
                      <option value="">
                        {(!row.instrumentId && row.instrument) ||
                          (lookups.instruments.length ? 'Not set' : noneYet('instruments'))}
                      </option>
                      {row.instrumentId && !lookups.instruments.some((x) => x.id === row.instrumentId) ? (
                        <option value={row.instrumentId}>{row.instrument}</option>
                      ) : null}
                      {lookups.instruments.map((x) => (
                        <option
                          key={x.id}
                          value={x.id}
                          disabled={x.id !== row.instrumentId && !instrumentUsable(x, today)}
                        >
                          {x.code} · {x.name}
                          {instrumentUsable(x, today)
                            ? ''
                            : x.nextDue
                              ? ' (calibration expired)'
                              : ' (not calibrated yet)'}
                        </option>
                      ))}
                    </select>
                  )}
                  <GaugeNote row={row} instruments={lookups.instruments} />
                </td>
                {columns.map((c, k) => {
                  const bad = Boolean(unread[k]) || judge(row.readings[k] ?? '', row) === 'NG';
                  return (
                    <td key={c} className="px-0.5">
                      <input
                        className={cn(
                          cell,
                          'text-center tabular-nums',
                          bad && 'border-red-600 font-semibold text-red-700 dark:text-red-300',
                        )}
                        aria-label={`${name}: ${c}${bad ? (unread[k] ? ', not a number' : ', out of limits') : ''}`}
                        aria-invalid={bad || undefined}
                        autoComplete="off"
                        {...form.register(at(`readings.${k}`), {
                          onChange: (e: { target: { value: string } }) => {
                            if (timed) form.setValue(at(`times.${k}`), e.target.value.trim() ? shopTime() : '');
                          },
                        })}
                      />
                      {timed ? (
                        <span className="block text-center text-[10px] leading-tight text-muted-foreground">
                          {row.times?.[k] || '—:—'}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
                <td className="px-2">
                  {auto || (result === 'NG' && row.result !== 'NG') ? (
                    <span
                      className={cn(
                        'font-semibold',
                        result === 'NG' ? 'text-red-700 dark:text-red-300' : 'text-success',
                      )}
                    >
                      {result === 'NG' ? 'NG' : 'OK'}
                    </span>
                  ) : (
                    <select className={cell} aria-label={`${name}: result`} {...form.register(at('result'))}>
                      <option value="">—</option>
                      <option value="OK">OK</option>
                      <option value="NG">NG</option>
                    </select>
                  )}
                </td>
                {fixed || readOnly ? null : (
                  <td>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${name}`}
                      onClick={() => remove(i)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {fixed || readOnly || fields.length >= MAX_ROWS[kind] ? null : (
        <div className="border-t border-border p-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append(formValues({ rows: [blankRow(kind)] }).rows)}
          >
            <Plus aria-hidden="true" /> Add parameter
          </Button>
        </div>
      )}
    </div>
  );
}

/** Serial number and calibration of the instrument: as saved with the report, or as it stands today. */
function GaugeNote({ row, instruments }: { row: InspectionRow; instruments: Lookups['instruments'] }) {
  const gauge = row.gauge || instruments.find((x) => x.id === row.instrumentId);
  if (!gauge || !(gauge.serialNo || gauge.nextDue)) return null;
  return (
    <span
      className={cn(
        'block text-[11px] leading-tight',
        gauge.calibration === 'overdue' ? 'font-medium text-destructive' : 'text-muted-foreground',
      )}
    >
      {[gauge.serialNo && `SN ${gauge.serialNo}`, gauge.nextDue && `Cal. due ${formatDay(gauge.nextDue)}`]
        .filter(Boolean)
        .join(' · ')}
    </span>
  );
}
