import { useId, useState } from 'react';
import { useFieldArray, useForm, useWatch, type Control, type FieldValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  MAX_PRODUCTION_RUNS,
  productionBand,
  productionFigures,
  productionReportSchema,
  type ProductionNames,
  type ProductionReport,
} from '@abvigor/shared';
import { FieldGrid, errorAt, formValues } from '../../components/common/record-dialog';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { ApiError, api, applyFieldIssues } from '../../lib/api';
import type { ProductionDraft } from '../../lib/excel/production';
import { shopToday } from '../../lib/format';
import { cn } from '../../lib/utils';
import { BAND, percent } from './production-sheet';

const BLANK = {
  operator: '',
  isOt: false,
  machine: '',
  item: '',
  setup: '',
  cycleTime: '',
  loadingTime: '',
  hours: '',
  actual: '',
  settingTime: '',
  breakdown: '',
  noElectricity: '',
  otHours: '',
};

type TextColumn = [name: keyof typeof BLANK, label: string, width: string, list?: keyof ProductionNames];
const NAMES: TextColumn[] = [
  ['machine', 'Machine number', 'w-24', 'machines'],
  ['item', 'Item name', 'min-w-56', 'items'],
  ['setup', 'Setup', 'w-28', 'setups'],
];
const FIGURES: TextColumn[] = [
  ['cycleTime', 'Cycle time (sec)', 'w-24'],
  ['loadingTime', 'Loading unloading (sec)', 'w-24'],
  ['hours', 'Total hours', 'w-20'],
  ['actual', 'Actual production', 'w-24'],
];
const LOST: TextColumn[] = [
  ['settingTime', 'Setting time (hrs)', 'w-20'],
  ['breakdown', 'M/C breakdown (hrs)', 'w-24'],
  ['noElectricity', 'No electricity (hrs)', 'w-24'],
  ['otHours', 'OT hours', 'w-20'],
];

/** One line for each operator on a machine. 100 % production and the percentage are worked out while typing. */
export function ProductionForm({
  report,
  draft,
  onSaved,
  onCancel,
}: {
  report: ProductionReport | null;
  draft?: ProductionDraft;
  onSaved: (report: ProductionReport) => void;
  onCancel: () => void;
}) {
  const client = useQueryClient();
  const listId = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const names = useQuery({
    queryKey: ['production', 'names'],
    queryFn: async () => (await api.get<ProductionNames>('/production/names')).data,
  });
  const form = useForm<FieldValues>({
    resolver: zodResolver(productionReportSchema as never) as never,
    defaultValues: report ? formValues(report) : (draft ?? { date: shopToday(), runs: [BLANK] }),
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'runs', keyName: 'key' });
  const errors = form.formState.errors;
  const general = errorAt(errors, 'runs.root') ?? errorAt(errors, 'runs');

  const submit = form.handleSubmit(
    async (values) => {
      setFormError(null);
      try {
        const { data } = await (report
          ? api.put<ProductionReport>(`/production/${report.id}`, values)
          : api.post<ProductionReport>('/production', values));
        toast.success('Production report saved');
        await client.invalidateQueries();
        onSaved(data);
      } catch (err) {
        if (err instanceof ApiError) applyFieldIssues(err.details, form.setError as never);
        setFormError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      }
    },
    () => setFormError('Some entries need attention. They are marked in red below.'),
  );

  const cell = ([name, label, width, list]: TextColumn, i: number) => {
    const error = errorAt(errors, `runs.${i}.${name}`);
    return (
      <td key={name} className={cn('py-0.5 pr-1.5', width)}>
        <Input
          {...form.register(`runs.${i}.${name}`)}
          inputMode={name in NUMERIC ? 'decimal' : undefined}
          className={name in NUMERIC ? 'text-right tabular-nums' : undefined}
          autoComplete="off"
          list={list ? `${listId}-${list}` : undefined}
          aria-label={`${label} ${i + 1}`}
          aria-invalid={error ? true : undefined}
        />
        {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
      </td>
    );
  };
  const heading = ([name, label]: TextColumn) => (
    <th key={name} className="pb-1 pr-1.5 align-bottom font-medium">
      {label}
    </th>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {formError ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {formError}
        </div>
      ) : null}
      {names.data
        ? (Object.keys(names.data) as Array<keyof ProductionNames>).map((k) => (
            <datalist key={k} id={`${listId}-${k}`}>
              {names.data[k].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          ))
        : null}
      <Card>
        <CardContent className="pt-4">
          <FieldGrid
            form={form}
            fields={[
              { name: 'date', label: 'Date', type: 'date', required: true },
              { name: 'generatorNote', label: 'M/C on generator' },
              { name: 'noOperatorNote', label: 'No operator' },
              { name: 'settingNote', label: 'Setting time' },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Machine runs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1560px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-7 pb-1" />
                  <th className="pb-1 pr-1.5 align-bottom font-medium">Operator name</th>
                  <th className="pb-1 pr-1.5 align-bottom font-medium">OT</th>
                  {NAMES.map(heading)}
                  {FIGURES.map(heading)}
                  <th className="pb-1 pr-1.5 text-right align-bottom font-medium">100% production</th>
                  <th className="pb-1 pr-1.5 text-right align-bottom font-medium">Production in %</th>
                  {LOST.map(heading)}
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {fields.map((f, i) => (
                  <tr key={f.key} className="align-top">
                    <td className="py-2 text-xs text-muted-foreground">{i + 1}</td>
                    {cell(['operator', 'Operator name', 'min-w-40', 'operators'], i)}
                    <td className="py-2 pr-1.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        aria-label={`Overtime ${i + 1}`}
                        {...form.register(`runs.${i}.isOt`)}
                      />
                    </td>
                    {NAMES.map((c) => cell(c, i))}
                    {FIGURES.map((c) => cell(c, i))}
                    <Figures control={form.control} index={i} />
                    {LOST.map((c) => cell(c, i))}
                    <td className="py-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove run ${i + 1}`}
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1.5"
            disabled={fields.length >= MAX_PRODUCTION_RUNS}
            onClick={() => append(BLANK)}
          >
            <Plus aria-hidden="true" /> Add machine
          </Button>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          Save report
        </Button>
      </div>
    </form>
  );
}

const NUMERIC = Object.fromEntries([...FIGURES, ...LOST].map(([name]) => [name, true]));

/** On its own, so typing in one line does not redraw the others. */
function Figures({ control, index }: { control: Control<FieldValues>; index: number }) {
  const [cycleTime, loadingTime, hours, actual] = (
    useWatch({
      control,
      name: ['cycleTime', 'loadingTime', 'hours', 'actual'].map((k) => `runs.${index}.${k}`),
    }) as unknown[]
  ).map((v) => Number(v) || 0) as [number, number, number, number];
  const { target, rate } = productionFigures({ cycleTime, loadingTime, hours, actual });
  return (
    <>
      <td className="py-2 pr-1.5 text-right tabular-nums">{target ? Math.round(target) : '—'}</td>
      <td className="py-1.5 pr-1.5 text-right tabular-nums">
        {rate === null ? (
          '—'
        ) : (
          <span className={cn('rounded px-1.5 py-0.5 font-medium', BAND[productionBand(rate)])}>{percent(rate)}</span>
        )}
      </td>
    </>
  );
}
