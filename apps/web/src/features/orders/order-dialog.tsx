import { useFieldArray, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  COMPANIES,
  COMPANY_KEYS,
  CURRENCIES,
  UNITS,
  buyerOrderSchema,
  type Attachment,
  type BuyerOrder,
  type Lookups,
} from '@abvigor/shared';
import { AttachmentsField, uploadFile } from '../../components/common/attachments';
import { FormLoadError, MasterHelp } from '../../components/common/master-help';
import { FieldGrid, FieldInput, RecordDialog, errorAt } from '../../components/common/record-dialog';
import { ScanBox } from '../../components/common/scan-box';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { partOptions, plain, useLookups, withSaved } from '../../lib/erp';
import { formatNumber, shopToday } from '../../lib/format';
import { partyField } from '../masters/party-field';

const BLANK = {
  id: '',
  type: 'ITEM',
  partId: '',
  buyerPartNo: '',
  description: '',
  qty: '',
  invoicedQty: '',
  unit: 'PCS',
  hsn: '',
  rate: '',
  gst: '',
};

export function OrderDialog({
  order,
  onClose,
  onSaved,
}: {
  order: BuyerOrder | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const lookups = useLookups();
  if (!lookups.data)
    return lookups.error ? (
      <FormLoadError error={lookups.error} onRetry={() => void lookups.refetch()} onClose={onClose} />
    ) : null;
  const { customers, parts } = lookups.data;
  return (
    <RecordDialog
      title={order ? `Edit order ${order.poNo}` : 'New buyer order'}
      description={order ? undefined : 'Type it in, or scan the buyer’s PO and check what was read.'}
      submitLabel="Save order"
      size="xl"
      schema={buyerOrderSchema}
      defaults={order ?? { company: 'abvigor', poDate: shopToday(), currency: 'INR', attachments: [], lines: [BLANK] }}
      onClose={onClose}
      onSave={async (input) => {
        const saved = await (order
          ? api.put<BuyerOrder>(`/orders/${order.id}`, input)
          : api.post<BuyerOrder>('/orders', input));
        toast.success(`Order ${saved.data.poNo} saved`);
        onSaved?.(saved.data.id);
      }}
    >
      {(form) => (
        <div className="space-y-4">
          {order ? null : <OrderScan form={form} parts={parts} />}
          <InvoiceScan form={form} parts={parts} />
          <FieldGrid
            form={form}
            fields={[
              partyField(
                form,
                'customer',
                customers,
                { id: order?.customerId, name: order?.customerName },
                { name: 'customerId', label: 'Buyer / customer', required: true, wide: true },
              ),
              { name: 'poNo', label: 'Buyer PO number', hint: 'Left blank, it gets our own number' },
              { name: 'poDate', label: 'PO date', type: 'date', required: true },
              { name: 'deliveryDate', label: 'Delivery due date', type: 'date' },
              { name: 'salesInvoiceNo', label: 'AB Vigor sales invoice no.' },
              { name: 'salesInvoiceDate', label: 'Sales invoice date', type: 'date' },
              { name: 'currency', label: 'Currency', type: 'select', options: plain(CURRENCIES) },
              {
                name: 'company',
                label: 'Order taken by',
                type: 'select',
                options: COMPANY_KEYS.map((k) => ({ value: k, label: COMPANIES[k].name })),
              },
              { name: 'remarks', label: 'Remarks', type: 'textarea' },
            ]}
          />
          <Lines form={form} order={order} parts={parts} />
          <AttachmentsField
            label="Buyer PO, sales invoice and other documents"
            module="orders"
            value={(form.watch('attachments') as Attachment[] | undefined) ?? []}
            onChange={(v) => form.setValue('attachments', v)}
          />
        </div>
      )}
    </RecordDialog>
  );
}

function Lines({
  form,
  order,
  parts,
}: {
  form: UseFormReturn<FieldValues>;
  order: BuyerOrder | null;
  parts: Lookups['parts'];
}) {
  // Its own key name, because `id` is the saved item the job cards point at.
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines', keyName: 'key' });
  const errors = form.formState.errors;
  // The part brings its buyer's number, name and unit; anything typed over them stays.
  const choosePart = (i: number, partId: string) => {
    const at = (k: string) => `lines.${i}.${k}`;
    const before = parts.find((p) => p.id === form.getValues(at('partId')));
    const next = parts.find((p) => p.id === partId);
    form.setValue(at('partId'), partId, { shouldDirty: true });
    if (!next) return;
    const fill = (key: string, old: string | null | undefined, value: string | null) => {
      const typed = String(form.getValues(at(key)) ?? '');
      if (!typed || typed === old) form.setValue(at(key), value ?? '');
    };
    fill('buyerPartNo', before?.customerPartNo, next.customerPartNo);
    fill('description', before?.name, next.name);
    fill('unit', before?.uom ?? 'PCS', next.uom);
  };
  const general = errorAt(errors, 'lines.root') ?? errorAt(errors, 'lines');
  return (
    <section>
      <h3 className="mb-1.5 text-sm font-semibold">Items</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1240px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-36 pb-1 font-medium">Line</th>
              <th className="pb-1 font-medium">Part</th>
              <th className="pb-1 font-medium">Buyer’s part no.</th>
              <th className="pb-1 font-medium">Description</th>
              <th className="w-28 pb-1 font-medium">PO qty</th>
              <th className="w-28 pb-1 font-medium">Invoiced qty</th>
              <th className="w-24 pb-1 font-medium">Unit</th>
              <th className="w-24 pb-1 font-medium">HSN/SAC</th>
              <th className="w-24 pb-1 font-medium">Rate</th>
              <th className="w-20 pb-1 font-medium">GST %</th>
              <th className="w-20 pb-1 text-right font-medium">Balance</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => {
              const at = (k: string) => `lines.${i}.${k}`;
              const saved = order?.lines.find((l) => l.id === form.getValues(at('id')));
              const options = withSaved(partOptions(parts), saved?.partId, saved?.partNo);
              return (
                <tr key={f.key} className="align-top">
                  {(
                    [
                      {
                        name: 'type',
                        label: 'Line type',
                        type: 'select',
                        options: [
                          { value: 'ITEM', label: 'Item' },
                          { value: 'SUB-ITEM', label: '↳ Sub-item' },
                        ],
                      },
                      {
                        name: 'partId',
                        label: 'Part',
                        type: 'select',
                        placeholder: 'Select part',
                        master: 'parts',
                        options,
                        onChange: (v: string) => choosePart(i, v),
                      },
                      { name: 'buyerPartNo', label: 'Buyer’s part no.' },
                      { name: 'description', label: 'Description' },
                      { name: 'qty', label: 'PO quantity', type: 'number', step: 'any' },
                      { name: 'invoicedQty', label: 'Invoiced quantity', type: 'number', step: 'any' },
                      { name: 'unit', label: 'Unit', type: 'select', options: plain(UNITS) },
                      { name: 'hsn', label: 'HSN/SAC' },
                      { name: 'rate', label: 'Rate', type: 'number', step: 'any' },
                      { name: 'gst', label: 'GST %', type: 'number', step: 'any' },
                    ] as const
                  ).map((def) => {
                    const error = errorAt(errors, at(def.name));
                    return (
                      <td key={def.name} className="py-0.5 pr-1.5">
                        <FieldInput
                          form={form}
                          def={{ ...def, name: at(def.name) } as Parameters<typeof FieldInput>[0]['def']}
                          aria-label={`${def.label} ${i + 1}`}
                        />
                        {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                      </td>
                    );
                  })}
                  <Balance qty={form.watch(at('qty'))} invoiced={form.watch(at('invoicedQty'))} />
                  <td className="py-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove item ${i + 1}`}
                      disabled={fields.length === 1 || Boolean(saved?.planned || saved?.sent)}
                      title={saved?.planned ? `${formatNumber(saved.planned)} pcs are on job cards` : undefined}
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
      {parts.length ? null : <MasterHelp master="parts" />}
      {general ? <p className="text-xs font-medium text-destructive">{general}</p> : null}
      <div className="mt-1.5 flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => append(BLANK)}>
          <Plus aria-hidden="true" /> Add item
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => append({ ...BLANK, type: 'SUB-ITEM' })}>
          Add sub-item
        </Button>
      </div>
    </section>
  );
}

function Balance({ qty, invoiced }: { qty: unknown; invoiced: unknown }) {
  const left = Number(((Number(qty) || 0) - (Number(invoiced) || 0)).toFixed(3));
  return (
    <td className={`py-2 text-right font-medium tabular-nums ${left < 0 ? 'text-destructive' : ''}`}>
      {formatNumber(left)}
    </td>
  );
}

/** Reads our own sales invoice and enters what it bills against the items of the order. */
function InvoiceScan({ form, parts }: { form: UseFormReturn<FieldValues>; parts: Lookups['parts'] }) {
  return (
    <ScanBox
      label="Scan sales invoice"
      read={async (file, onProgress) => {
        const { parseInvoiceLines, readDocument } = await import('../../lib/scan');
        const found = parseInvoiceLines(await readDocument(file, onProgress), parts);
        if (found.invoiceNo) form.setValue('salesInvoiceNo', found.invoiceNo);
        if (found.date && found.date <= shopToday()) form.setValue('salesInvoiceDate', found.date);
        const billed = new Map<string, number>();
        for (const l of found.lines) billed.set(l.partId, (billed.get(l.partId) ?? 0) + l.qty);
        let filled = 0;
        (form.getValues('lines') as Array<{ partId: string }>).forEach((line, i) => {
          const qty = billed.get(line.partId);
          if (qty === undefined) return;
          form.setValue(`lines.${i}.invoicedQty`, String(qty));
          billed.delete(line.partId);
          filled += 1;
        });
        onProgress('Attaching the file');
        const attached = await uploadFile('orders', file);
        const before = (form.getValues('attachments') as Attachment[] | undefined) ?? [];
        form.setValue('attachments', [...before, attached]);
        return `${found.invoiceNo ? `Read invoice ${found.invoiceNo}` : 'The invoice number could not be read, please type it'}. ${filled} item(s) matched. Check everything before saving.`;
      }}
    />
  );
}

/** Fills the form from the buyer's PO and attaches the file. Everything stays editable. */
function OrderScan({ form, parts }: { form: UseFormReturn<FieldValues>; parts: Lookups['parts'] }) {
  return (
    <ScanBox
      label="Scan buyer PO"
      read={async (file, onProgress) => {
        const { parseOrder, readDocument } = await import('../../lib/scan');
        const found = parseOrder(await readDocument(file, onProgress), parts);
        if (found.poNo) form.setValue('poNo', found.poNo);
        if (found.date && found.date <= shopToday()) form.setValue('poDate', found.date);
        if (found.lines.length)
          form.setValue(
            'lines',
            found.lines.map((l) => ({
              ...BLANK,
              ...l,
              buyerPartNo: parts.find((p) => p.id === l.partId)?.customerPartNo ?? '',
              qty: String(l.qty),
            })),
          );
        onProgress('Attaching the file');
        const attached = await uploadFile('orders', file);
        const before = (form.getValues('attachments') as Attachment[] | undefined) ?? [];
        form.setValue('attachments', [...before, attached]);
        if (!found.lines.length) return 'The file is attached, but no items could be read. Please type them in.';
        const unknown = found.lines.filter((l) => !l.partId).length;
        return `Read ${found.lines.length} item(s)${unknown ? `; ${unknown} not matched to a part, please select` : ''}. Check everything before saving.`;
      }}
    />
  );
}
