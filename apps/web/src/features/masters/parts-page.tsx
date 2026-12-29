import { useState } from 'react';
import { useFieldArray, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  DEFAULT_ROUTE,
  INSTRUMENT_CHANGE_REASONS,
  UNITS,
  instrumentUsable,
  partSchema,
  type Attachment,
  type InstrumentChange,
  type Part,
} from '@abvigor/shared';
import { AttachmentLinks, AttachmentsField } from '../../components/common/attachments';
import { FormLoadError, noneYet } from '../../components/common/master-help';
import { ACTIVE_FILTER, ListPage, Stacked } from '../../components/common/list-page';
import { MoreDetails } from '../../components/common/more-details';
import { FieldGrid, FieldInput, RecordDialog, errorAt } from '../../components/common/record-dialog';
import { RouteField } from '../../components/common/route-field';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/input';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { plain, useLookups, useRecord } from '../../lib/erp';
import { formatDay, shopToday } from '../../lib/format';
import { DimensionsField } from './dimensions-field';
import { DeleteButton, EditButton } from './record-actions';
import { partyField } from './party-field';
import { ACTIVE_FIELD, inactiveBadge, withStatusText } from './simple-pages';

export function PartsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const mayEdit = can('masters.edit');
  const add = mayEdit ? (
    <Button size="sm" onClick={() => setEditing('new')}>
      <Plus aria-hidden="true" /> Add part
    </Button>
  ) : undefined;
  return (
    <>
      <ListPage<Part>
        title="Part master"
        description="The specifications set here fill the inspection reports by themselves."
        path="/masters/parts"
        register="parts"
        filters={[ACTIVE_FILTER]}
        actions={add}
        searchPlaceholder="Search part, grade, drawing or buyer"
        empty={{ title: 'No parts yet', description: 'Add the first part to start taking orders.', action: add }}
        columns={[
          {
            key: 'part',
            sort: true,
            header: 'Part',
            cell: (p) => (
              <Stacked
                top={
                  <>
                    {p.partNo}
                    {inactiveBadge(p)}
                  </>
                }
                sub={p.name}
              />
            ),
          },
          {
            key: 'buyer',
            sort: true,
            header: 'Buyer',
            cell: (p) => <Stacked top={p.customerName ?? '—'} sub={p.customerPartNo} />,
          },
          { key: 'grade', sort: true, header: 'Grade', cell: (p) => p.grade ?? '—', hideBelow: 'md' },
          {
            key: 'weight',
            sort: true,
            header: 'g / pc',
            cell: (p) => p.weightGrams ?? '—',
            className: 'text-right',
            hideBelow: 'md',
          },
          {
            key: 'specs',
            sort: true,
            header: 'Specifications',
            cell: (p) => `${p.setupSpecs.length} setup · ${p.finalSpecs.length} final`,
            hideBelow: 'lg',
          },
          { key: 'drawings', header: 'Drawing', cell: (p) => <AttachmentLinks files={p.drawings} />, hideBelow: 'lg' },
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            className: 'w-20 text-right',
            cell: (p) => (
              <div className="flex justify-end">
                {mayEdit ? <EditButton name={p.partNo} onClick={() => setEditing(p.id)} /> : null}
                {can('masters.delete') ? (
                  <DeleteButton path={`/masters/parts/${p.id}`} name={p.partNo} what="part" />
                ) : null}
              </div>
            ),
          },
        ]}
      />
      {editing ? <PartDialog id={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function PartDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const lookups = useLookups();
  const saved = useRecord<Part & { instrumentChanges: InstrumentChange[] }>(id ? `/masters/parts/${id}` : null);
  const part = saved.data;
  const failed = lookups.error ?? saved.error;
  if (!lookups.data || (id && (!part || saved.isFetching)))
    return failed ? (
      <FormLoadError
        error={failed}
        onRetry={() => void Promise.all([lookups.refetch(), id ? saved.refetch() : null])}
        onClose={onClose}
      />
    ) : null;
  const { customers, suppliers, processes } = lookups.data;
  return (
    <RecordDialog
      title={part ? `Edit ${part.partNo}` : 'Add part'}
      submitLabel="Save part"
      size="xl"
      schema={partSchema}
      defaults={{
        ...(part ? withStatusText(part) : { isActive: 'true', uom: 'PCS' }),
        route: part?.route ?? [...DEFAULT_ROUTE],
        processes: part?.processes ?? [],
        setupSpecs: part?.setupSpecs ?? [],
        finalSpecs: part?.finalSpecs ?? [],
        drawings: part?.drawings ?? [],
        dimensions: part?.dimensions ?? [],
        instrumentChangeDate: shopToday(),
      }}
      onClose={onClose}
      onSave={async (input) => {
        await (id ? api.put(`/masters/parts/${id}`, input) : api.post('/masters/parts', input));
        toast.success('Part saved');
      }}
    >
      {(form) => (
        <div className="space-y-5">
          <FieldGrid
            form={form}
            fields={[
              { name: 'partNo', label: 'Part number', required: true },
              { name: 'name', label: 'Part name', required: true, wide: true },
              { name: 'grade', label: 'Material grade' },
              partyField(
                form,
                'customer',
                customers,
                { id: part?.customerId, name: part?.customerName },
                { name: 'customerId', label: 'Primary customer' },
              ),
              { name: 'customerPartNo', label: 'Buyer’s part no.' },
              { name: 'weightGrams', label: 'Weight per piece (g)', type: 'number', step: 'any' },
              { name: 'uom', label: 'Unit', type: 'select', options: plain(UNITS) },
              ...(part ? [ACTIVE_FIELD] : []),
            ]}
          />
          {can('jobs.view') ? <RouteField form={form} /> : null}
          <Specs form={form} name="setupSpecs" title="Setup & in-process specification" max={12} />
          <Specs form={form} name="finalSpecs" title="Final inspection specification" max={14} copyFrom="setupSpecs" />
          {part ? <ReasonField form={form} part={part} /> : null}
          <AttachmentsField
            label="Drawings"
            module="masters"
            value={(form.watch('drawings') as Attachment[] | undefined) ?? []}
            onChange={(v) => form.setValue('drawings', v, { shouldDirty: true })}
          />
          <MoreDetails label="Dimensions from the drawing">
            <DimensionsField form={form} max={{ setup: 12, final: 14 }} />
          </MoreDetails>
          <MoreDetails>
            <FieldGrid
              form={form}
              fields={[
                { name: 'drawingNo', label: 'Drawing no.' },
                { name: 'drawingRev', label: 'Revision' },
                { name: 'spec', label: 'Material specification', wide: true },
                partyField(
                  form,
                  'supplier',
                  suppliers,
                  { id: part?.supplierId, name: part?.supplierName },
                  { name: 'supplierId', label: 'Preferred supplier' },
                ),
                { name: 'reorderLevel', label: 'Reorder level', type: 'number', step: 'any' },
                { name: 'minStock', label: 'Minimum stock', type: 'number', step: 'any' },
                { name: 'maxStock', label: 'Maximum stock', type: 'number', step: 'any' },
                { name: 'standardCost', label: 'Standard cost', type: 'number', step: 'any' },
                { name: 'storageLocation', label: 'Storage location' },
              ]}
            />
            <fieldset className="mt-3">
              <legend className="mb-1 text-sm font-medium">Jobwork processes of this part</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {[...new Set([...processes.map((p) => p.name), ...(part?.processes ?? [])])].map((name) => (
                  <label key={name} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" value={name} className="accent-primary" {...form.register('processes')} />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
          </MoreDetails>
          {part?.instrumentChanges.length ? (
            <MoreDetails label="Instrument changes" open={false}>
              <ul className="space-y-1.5 text-sm">
                {part.instrumentChanges.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium">
                      {c.specGroup} · {c.parameter}
                    </span>
                    : {c.previous} → {c.next}. {c.reason}{' '}
                    <span className="text-muted-foreground">
                      ({c.changedBy ?? 'Unknown'}, {formatDay(c.changedOn)})
                    </span>
                  </li>
                ))}
              </ul>
            </MoreDetails>
          ) : null}
        </div>
      )}
    </RecordDialog>
  );
}

/** Shown once an instrument already on the part has been swapped, because the reason goes into its history. */
function ReasonField({ form, part }: { form: UseFormReturn<FieldValues>; part: Part }) {
  const swapped = (['setupSpecs', 'finalSpecs'] as const).some((group) =>
    ((form.watch(group) as Part['setupSpecs'] | undefined) ?? []).some((row) => {
      const old = part[group].find((o) => o.parameter.toLowerCase() === row.parameter.trim().toLowerCase());
      return old?.instrumentId && old.instrumentId !== (row.instrumentId || null);
    }),
  );
  if (!swapped) return null;
  return (
    <FieldGrid
      form={form}
      fields={[
        {
          name: 'instrumentChangeReason',
          label: 'Reason for changing the instrument',
          required: true,
          wide: true,
          suggestions: plain(INSTRUMENT_CHANGE_REASONS),
          hint: 'Choose one or type another. Your name is recorded with it.',
        },
        { name: 'instrumentChangeDate', label: 'Changed on', type: 'date' },
      ]}
    />
  );
}

const BLANK = { parameter: '', spec: '', min: '', max: '', instrumentId: '', instrument: '' };

function Specs({
  form,
  name,
  title,
  max,
  copyFrom,
}: {
  form: UseFormReturn<FieldValues>;
  name: string;
  title: string;
  max: number;
  copyFrom?: string;
}) {
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name });
  const instruments = useLookups().data?.instruments ?? [];
  const today = shopToday();
  return (
    <section>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {copyFrom ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => replace((form.getValues(copyFrom) as object[]).map((r) => ({ ...BLANK, ...r })))}
          >
            <Copy aria-hidden="true" /> Copy from setup
          </Button>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="pb-1 font-medium">Parameter</th>
              <th className="pb-1 font-medium">Specification</th>
              <th className="w-24 pb-1 font-medium">Min</th>
              <th className="w-24 pb-1 font-medium">Max</th>
              <th className="pb-1 font-medium">Instrument</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => {
              const at = (k: string) => `${name}.${i}.${k}`;
              const picked = String(form.watch(at('instrumentId')) ?? '');
              const error = ['parameter', 'min', 'max'].map((k) => errorAt(form.formState.errors, at(k))).find(Boolean);
              return (
                <tr key={f.id} className="align-top">
                  <td className="py-0.5 pr-1.5">
                    <FieldInput
                      form={form}
                      def={{ name: at('parameter'), label: 'Parameter' }}
                      aria-label={`Parameter ${i + 1}`}
                    />
                    {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                  </td>
                  <td className="py-0.5 pr-1.5">
                    <FieldInput
                      form={form}
                      def={{ name: at('spec'), label: 'Specification', placeholder: '25 ± 0.2' }}
                      aria-label={`Specification ${i + 1}`}
                    />
                  </td>
                  {(['min', 'max'] as const).map((k) => (
                    <td key={k} className="py-0.5 pr-1.5">
                      <FieldInput
                        form={form}
                        def={{ name: at(k), label: k, step: 'any' }}
                        aria-label={`${k === 'min' ? 'Minimum' : 'Maximum'} ${i + 1}`}
                      />
                    </td>
                  ))}
                  <td className="py-0.5 pr-1.5">
                    <Select
                      aria-label={`Instrument ${i + 1}`}
                      value={picked}
                      onChange={(e) => {
                        const next = instruments.find((x) => x.id === e.target.value);
                        form.setValue(at('instrumentId'), e.target.value, { shouldDirty: true });
                        form.setValue(at('instrument'), next ? `${next.code} ${next.name}` : '');
                      }}
                    >
                      <option value="">
                        {(!picked && String(form.watch(at('instrument')) ?? '')) ||
                          (instruments.length ? 'Not set' : noneYet('instruments'))}
                      </option>
                      {picked && !instruments.some((x) => x.id === picked) ? (
                        <option value={picked}>
                          {String(form.watch(at('instrument')) ?? '') || 'Saved instrument'}
                        </option>
                      ) : null}
                      {instruments.map((x) => (
                        <option key={x.id} value={x.id} disabled={x.id !== picked && !instrumentUsable(x, today)}>
                          {x.code} · {x.name}
                          {instrumentUsable(x, today)
                            ? ''
                            : x.nextDue
                              ? ' (calibration expired)'
                              : ' (not calibrated yet)'}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="py-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove row ${i + 1}`}
                      onClick={() => remove(i)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {fields.length < max ? (
        <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={() => append(BLANK)}>
          <Plus aria-hidden="true" /> Add parameter
        </Button>
      ) : null}
    </section>
  );
}
