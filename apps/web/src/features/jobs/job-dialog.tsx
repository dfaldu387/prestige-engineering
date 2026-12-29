import { useQuery } from '@tanstack/react-query';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { DEFAULT_ROUTE, jobSchema, type InspectionListItem, type Job, type Lookups, type Stage } from '@abvigor/shared';
import { MoreDetails } from '../../components/common/more-details';
import { FormLoadError } from '../../components/common/master-help';
import { FieldGrid, RecordDialog } from '../../components/common/record-dialog';
import { FormField } from '../../components/common/form-field';
import { RouteField } from '../../components/common/route-field';
import { Select } from '../../components/ui/input';
import { api } from '../../lib/api';
import { partOptions, useLookups, withSaved, type Option } from '../../lib/erp';
import { formatDay, formatNumber, shopToday } from '../../lib/format';

export interface JobSeed {
  orderLineId: string | null;
  partId: string;
  qty: number;
  dueDate: string | null;
}
interface OpenLine extends Omit<JobSeed, 'orderLineId'> {
  id: string;
  poNo: string;
  customerName: string;
  deliveryDate: string | null;
  partNo: string;
  planned: number;
}

const routeOf = (parts: Lookups['parts'], partId: string): Stage[] =>
  parts.find((p) => p.id === partId)?.route ?? [...DEFAULT_ROUTE];

/** Raise or edit a job card. Choosing an order item fills the part, quantity, due date and route. */
export function JobDialog({
  job,
  seed,
  onClose,
  onSaved,
}: {
  job: Job | null;
  seed?: JobSeed;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const lookups = useLookups();
  const lines = useQuery({
    queryKey: ['orders', 'open-lines'],
    queryFn: async () => (await api.get<OpenLine[]>('/orders/open-lines')).data,
  });
  const lots = useQuery({
    queryKey: ['inspections', 'lots'],
    queryFn: async () => (await api.get<InspectionListItem[]>('/inspections/lots')).data,
  });
  const failed = lookups.error ?? lines.error ?? lots.error;
  if (!lookups.data || !lines.data || !lots.data)
    return failed ? (
      <FormLoadError
        error={failed}
        onRetry={() => void Promise.all([lookups.refetch(), lines.refetch(), lots.refetch()])}
        onClose={onClose}
      />
    ) : null;
  const { parts } = lookups.data;

  const chooseLine = (form: UseFormReturn<FieldValues>, id: string) => {
    form.setValue('orderLineId', id);
    const line = lines.data.find((l) => l.id === id);
    if (!line) return;
    form.setValue('partId', line.partId);
    form.setValue('qty', String(line.qty - line.planned));
    form.setValue('dueDate', line.deliveryDate ?? '');
    form.setValue('route', routeOf(parts, line.partId));
  };

  return (
    <RecordDialog
      title={job ? `Edit ${job.jobNo}` : 'New job card'}
      submitLabel={job ? 'Save job card' : 'Raise job card'}
      size="lg"
      schema={jobSchema}
      defaults={
        job ?? {
          startDate: shopToday(),
          ...seed,
          orderLineId: seed?.orderLineId ?? null,
          partId: seed?.partId ?? null,
          route: seed ? routeOf(parts, seed.partId) : [...DEFAULT_ROUTE],
        }
      }
      onClose={onClose}
      onSave={async (input) => {
        const saved = await (job ? api.put<Job>(`/jobs/${job.id}`, input) : api.post<Job>('/jobs', input));
        toast.success(`Job card ${saved.data.jobNo} saved`);
        onSaved?.(saved.data.id);
      }}
    >
      {(form) => {
        const partId = String(form.watch('partId') ?? '');
        const lineId = String(form.watch('orderLineId') ?? '');
        const lineOptions = withSaved(
          lines.data.map((l) => ({
            value: l.id,
            label: `${l.poNo} · ${l.partNo} · ${l.customerName} · ${formatNumber(l.qty - l.planned)} to plan`,
          })),
          job?.orderLineId,
          `${job?.poNo} · ${job?.partNo}`,
        );
        // Lots of the same part first. Bar stock is often received under its own part, so others stay selectable.
        const lotOptions: Option[] = [...lots.data]
          .sort((a, b) => Number(b.partId === partId) - Number(a.partId === partId))
          .map((l) => ({
            value: l.id,
            label: `${l.reportNo} · ${l.partNo} · heat ${l.heatNo ?? '—'} · ${l.supplierName ?? ''} · ${formatDay(l.date)}`,
          }));
        return (
          <div className="space-y-4">
            <FormField label="For buyer order item" hint="Leave as “for stock” when it is not made against an order">
              <Select value={lineId} onChange={(e) => chooseLine(form, e.target.value)}>
                <option value="">For stock (no order)</option>
                {lineOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FieldGrid
              form={form}
              fields={[
                {
                  name: 'partId',
                  label: 'Part',
                  type: 'select',
                  placeholder: 'Select part',
                  master: 'parts',
                  options: withSaved(partOptions(parts), job?.partId, job?.partNo),
                  required: true,
                  wide: true,
                },
                { name: 'qty', label: 'Quantity (pcs)', type: 'number', required: true },
                { name: 'dueDate', label: 'Due date', type: 'date' },
                {
                  name: 'receiptId',
                  label: 'Material lot',
                  type: 'select',
                  placeholder: 'Not received yet',
                  options: withSaved(lotOptions, job?.receiptId, job?.receiptNo),
                  hint: 'From receiving inspection. Its heat number goes on every report.',
                  wide: true,
                },
              ]}
            />
            <RouteField form={form} />
            <MoreDetails>
              <FieldGrid
                form={form}
                fields={[
                  {
                    name: 'jobNo',
                    label: 'Job card no.',
                    hint: job ? undefined : 'Left blank, the next number is given',
                  },
                  { name: 'startDate', label: 'Start date', type: 'date', required: true },
                  { name: 'heatNo', label: 'Heat no.', hint: 'Taken from the lot when blank' },
                  { name: 'remarks', label: 'Remarks', type: 'textarea' },
                ]}
              />
            </MoreDetails>
          </div>
        );
      }}
    </RecordDialog>
  );
}
