import { useEffect } from 'react';
import { useFieldArray, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  isInterState,
  lineTaxable,
  purchaseOrderTotals,
  purchaseSchema,
  sumTaxed,
  taxLine,
  toPaise,
  type Attachment,
  type OpenOrderLine,
  type Party,
  type Purchase,
  type PurchaseKind,
} from '@abvigor/shared';
import { AttachmentsField } from '../../components/common/attachments';
import { FormLoadError } from '../../components/common/master-help';
import { FieldGrid, FieldInput, RecordDialog, errorAt, type FieldDef } from '../../components/common/record-dialog';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { useLookups, withSaved } from '../../lib/erp';
import { formatMoney, formatNumber, shopToday } from '../../lib/format';
import { partyField } from '../masters/party-field';

const BLANK = {
  id: '',
  orderLineId: '',
  item: '',
  hsn: '',
  qty: '',
  rate: '',
  packing: '',
  discount: '',
  taxable: '',
  gst: '18',
};
const NAMES = { order: 'purchase order', bill: 'purchase bill' } as const;

interface Sums {
  taxable: number;
  gst: number;
  /** Before anything typed over it. */
  total: number;
}
type Line = { taxable: number; gst: number };
function sums(kind: PurchaseKind, lines: Line[], discount: number, away: boolean): Sums {
  if (kind === 'order') {
    const t = purchaseOrderTotals(lines, discount, away);
    return { taxable: t.taxable, gst: t.tax, total: t.total };
  }
  const t = sumTaxed(
    lines.map((l) => taxLine(l.taxable, l.gst, away)),
    away,
  );
  return { taxable: t.taxable, gst: toPaise(t.tax1 + (t.tax2 ?? 0)), total: Math.round(t.net) };
}

export function PurchaseDialog({
  kind,
  record,
  onClose,
  onSaved,
}: {
  kind: PurchaseKind;
  record: Purchase | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const lookups = useLookups();
  if (!lookups.data)
    return lookups.error ? (
      <FormLoadError error={lookups.error} onRetry={() => void lookups.refetch()} onClose={onClose} />
    ) : null;
  const { suppliers } = lookups.data;
  // A total is shown only when it was typed over, so that it keeps following the items otherwise.
  const own = record
    ? sums(kind, record.lines, record.discount, isInterState(record.supplier)).total !== record.total
    : false;
  const fields: FieldDef[] =
    kind === 'order'
      ? [
          { name: 'number', label: 'Purchase order no.', hint: 'Left blank, the next PI number is given' },
          { name: 'date', label: 'Order date', type: 'date', required: true },
          { name: 'reference', label: 'Again ref.', placeholder: 'BY PHONE' },
          { name: 'deliveryDate', label: 'Delivery date', type: 'date' },
          { name: 'deliveryAt', label: 'Delivery at' },
          { name: 'paymentTerm', label: 'Payment term' },
          { name: 'discount', label: 'Discount on the order', type: 'number', step: 'any' },
        ]
      : [
          { name: 'number', label: 'Bill no.', required: true },
          { name: 'date', label: 'Bill date', type: 'date', required: true },
          { name: 'reference', label: 'Purchase ref.', hint: 'Our order number, or BY PHONE' },
          { name: 'orderDate', label: 'Purchase order date', type: 'date' },
        ];
  return (
    <RecordDialog
      title={record ? `Edit ${NAMES[kind]} ${record.number}` : `New ${NAMES[kind]}`}
      submitLabel={`Save ${NAMES[kind]}`}
      size="xl"
      schema={purchaseSchema}
      defaults={
        record
          ? { ...record, discount: record.discount || '', total: own ? record.total : '' }
          : {
              kind,
              date: shopToday(),
              ...(kind === 'order' ? { deliveryAt: 'OUR PLANT', paymentTerm: '45 DAYS' } : {}),
              attachments: [],
              lines: [BLANK],
            }
      }
      onClose={onClose}
      onSave={async (input) => {
        const { data } = await (record
          ? api.put<Purchase>(`/purchases/${record.id}`, input)
          : api.post<Purchase>('/purchases', input));
        toast.success(`Saved ${NAMES[kind]} ${data.number}`);
        onSaved?.(data.id);
      }}
    >
      {(form) => (
        <div className="space-y-4">
          <FieldGrid
            form={form}
            fields={[
              partyField(
                form,
                'supplier',
                suppliers,
                { id: record?.supplierId, name: record?.supplier.name },
                { name: 'supplierId', label: 'Supplier', required: true, wide: true },
              ),
              ...fields,
            ]}
          />
          <Lines form={form} kind={kind} record={record} />
          <Totals form={form} kind={kind} suppliers={suppliers} />
          <FieldGrid
            form={form}
            fields={[
              {
                name: 'total',
                label: 'Grand total, if different',
                type: 'number',
                step: 'any',
                hint: 'Only when it was rounded by hand',
              },
              { name: 'note', label: 'Note', type: 'textarea' },
            ]}
          />
          <AttachmentsField
            label={kind === 'order' ? 'Quotation and other documents' : 'The supplier’s bill'}
            module="purchases"
            value={(form.watch('attachments') as Attachment[] | undefined) ?? []}
            onChange={(v) => form.setValue('attachments', v)}
          />
        </div>
      )}
    </RecordDialog>
  );
}

const number = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v) || 0);

/** The supplier's order lines that a bill can be entered against, and what choosing one fills in. */
function useOrderLines(form: UseFormReturn<FieldValues>, kind: PurchaseKind, record: Purchase | null) {
  const supplierId = kind === 'bill' ? String(form.watch('supplierId') ?? '') : '';
  const { data: open } = useQuery({
    queryKey: ['purchases', 'order-lines', supplierId, record?.id],
    queryFn: async () =>
      (await api.get<OpenOrderLine[]>('/purchases/order-lines', { supplierId, billId: record?.id ?? '' })).data,
    enabled: Boolean(supplierId),
  });
  // Another supplier has other orders.
  useEffect(() => {
    if (!open) return;
    (form.getValues('lines') as Array<{ orderLineId?: string }>).forEach((l, i) => {
      if (l.orderLineId && !open.some((o) => o.id === l.orderLineId)) form.setValue(`lines.${i}.orderLineId`, '');
    });
  }, [form, open]);
  const options = (open ?? []).map((l) => {
    const left = l.qty === null ? null : Math.max(Number((l.qty - l.billed).toFixed(3)), 0);
    const parts = [
      l.orderNo,
      l.item,
      l.rate === null ? '' : `@ ${l.rate}`,
      left === null ? '' : `${formatNumber(left)} left`,
    ];
    return { value: l.id, label: parts.filter(Boolean).join(' · ') };
  });
  const choose = (i: number, value: string) => {
    form.setValue(`lines.${i}.orderLineId`, value, { shouldDirty: true });
    const l = open?.find((o) => o.id === value);
    if (!l) return;
    // Figures already typed from the bill are left alone.
    if (!form.getValues(`lines.${i}.item`)) {
      const qty = l.qty === null ? null : Math.max(Number((l.qty - l.billed).toFixed(3)), 0);
      const filled = {
        item: l.item,
        hsn: l.hsn,
        qty,
        rate: l.rate,
        gst: l.gst,
        taxable: lineTaxable({ qty, rate: l.rate }),
      };
      for (const [key, v] of Object.entries(filled))
        form.setValue(`lines.${i}.${key}`, v === null ? '' : String(v), { shouldDirty: true });
    }
    const chosen = (form.getValues('lines') as Array<{ orderLineId?: string }>).flatMap(
      (line) => open?.find((o) => o.id === line.orderLineId)?.orderNo ?? [],
    );
    const numbers = [...new Set(chosen)].join(', ');
    if (numbers.startsWith(String(form.getValues('reference') ?? ''))) form.setValue('reference', numbers);
    if (!form.getValues('orderDate')) form.setValue('orderDate', l.orderDate);
  };
  return { options, choose };
}

function Lines({
  form,
  kind,
  record,
}: {
  form: UseFormReturn<FieldValues>;
  kind: PurchaseKind;
  record: Purchase | null;
}) {
  const orders = useOrderLines(form, kind, record);
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines', keyName: 'key' });
  // The taxable amount follows the figures it is made of, and can then be corrected.
  useEffect(() => {
    const watching = form.watch((_values, { name, type }) => {
      const [, i, key] = /^lines\.(\d+)\.(qty|rate|packing|discount)$/.exec(name ?? '') ?? [];
      if (type !== 'change' || !key) return;
      const get = (k: string) => number(form.getValues(`lines.${i}.${k}`));
      const taxable = lineTaxable({
        qty: get('qty'),
        rate: get('rate'),
        packing: get('packing'),
        discount: get('discount'),
      });
      if (taxable !== null) form.setValue(`lines.${i}.taxable`, String(taxable), { shouldDirty: true });
    });
    return () => watching.unsubscribe();
  }, [form]);
  const against: Array<FieldDef & { width: string }> =
    kind === 'bill'
      ? [{ name: 'orderLineId', label: 'Against order', type: 'select', placeholder: 'None', width: 'w-44' }]
      : [];
  const columns: Array<FieldDef & { width: string }> = [
    ...against,
    { name: 'item', label: 'Item', width: '' },
    { name: 'hsn', label: 'HSN/SAC', width: 'w-28' },
    { name: 'qty', label: 'Quantity', type: 'number', step: 'any', width: 'w-28' },
    { name: 'rate', label: 'Rate', type: 'number', step: 'any', width: 'w-28' },
    kind === 'order'
      ? { name: 'discount', label: 'Discount', type: 'number', step: 'any', width: 'w-28' }
      : { name: 'packing', label: 'P & F', type: 'number', step: 'any', width: 'w-28' },
    { name: 'gst', label: 'GST %', type: 'number', step: 'any', width: 'w-20' },
    { name: 'taxable', label: 'Taxable amount', type: 'number', step: 'any', width: 'w-32' },
  ];
  const { errors } = form.formState;
  const general = errorAt(errors, 'lines.root') ?? errorAt(errors, 'lines');
  return (
    <section>
      <h3 className="mb-1.5 text-sm font-semibold">Items</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              {columns.map((c) => (
                <th key={c.name} className={`${c.width} pb-1 font-medium`}>
                  {c.label}
                </th>
              ))}
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => (
              <tr key={f.key} className="align-top">
                {columns.map(({ width: _width, ...column }) => {
                  const name = `lines.${i}.${column.name}`;
                  const saved = record?.lines.find((l) => l.orderLineId === form.watch(name));
                  const def: FieldDef =
                    column.name === 'orderLineId'
                      ? {
                          ...column,
                          options: withSaved(orders.options, saved?.orderLineId, saved?.orderNo),
                          onChange: (v) => orders.choose(i, v),
                        }
                      : column;
                  const error = errorAt(errors, name);
                  return (
                    <td key={def.name} className="py-0.5 pr-1.5">
                      <FieldInput form={form} def={def} name={name} aria-label={`${def.label} ${i + 1}`} />
                      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                    </td>
                  );
                })}
                <td className="py-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove item ${i + 1}`}
                    disabled={fields.length === 1}
                    onClick={() => remove(i)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {general ? <p className="text-xs font-medium text-destructive">{general}</p> : null}
      <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={() => append(BLANK)}>
        <Plus aria-hidden="true" /> Add item
      </Button>
    </section>
  );
}

function Totals({
  form,
  kind,
  suppliers,
}: {
  form: UseFormReturn<FieldValues>;
  kind: PurchaseKind;
  suppliers: Party[];
}) {
  const supplier = suppliers.find((s) => s.id === form.watch('supplierId'));
  const away = supplier ? isInterState(supplier) : false;
  const lines = ((form.watch('lines') as Array<Record<string, unknown>> | undefined) ?? []).map((l) => ({
    taxable: number(l.taxable) ?? 0,
    gst: number(l.gst) ?? 0,
  }));
  const t = sums(kind, lines, number(form.watch('discount')) ?? 0, away);
  return (
    <p className="text-right text-sm tabular-nums" aria-live="polite">
      Taxable {formatMoney(t.taxable)} + {away ? 'IGST' : 'CGST and SGST'} {formatMoney(t.gst)} ={' '}
      <strong>{formatMoney(number(form.watch('total')) ?? t.total)}</strong>
    </p>
  );
}
