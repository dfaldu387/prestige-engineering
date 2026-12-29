import { useState } from 'react';
import { useFieldArray, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { ArrowRight, Plus, ScanLine, Trash2 } from 'lucide-react';
import {
  DIMENSION_STAGES,
  DIMENSION_STAGE_LABELS,
  DIMENSION_UNITS,
  dimensionLimits,
  type Attachment,
  type PartDimension,
  type SpecRow,
} from '@abvigor/shared';
import { FieldInput, errorAt, formValues, type FieldDef } from '../../components/common/record-dialog';
import { noneYet } from '../../components/common/master-help';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/input';
import { API_BASE } from '../../lib/api';
import { plain, useLookups } from '../../lib/erp';

const BLANK = {
  parameter: '',
  nominal: '',
  upperTol: '',
  lowerTol: '',
  unit: 'mm',
  stage: 'both',
  instrumentId: '',
  instrument: '',
  page: '',
  callout: '',
};
const number = (v: unknown) =>
  v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
/** What the inputs hold is text. A size without a tolerance has no limits: MIN = MAX would fail every real reading. */
const limitsOf = (d: PartDimension) =>
  number(d.upperTol) || number(d.lowerTol)
    ? dimensionLimits({ nominal: number(d.nominal), upperTol: number(d.upperTol), lowerTol: number(d.lowerTol) })
    : null;

const specText = (d: PartDimension) => {
  const up = number(d.upperTol) ?? 0;
  const low = number(d.lowerTol) ?? 0;
  const tolerance = up === low ? (up ? ` ± ${up}` : '') : ` +${up}/-${low}`;
  return `${d.nominal}${tolerance} ${d.unit}`;
};

/** Adds checked dimensions to a specification. A parameter already there gets the new limits and keeps its place. */
export function addDimensions(rows: SpecRow[], dimensions: PartDimension[]): SpecRow[] {
  const key = (r: { parameter: string }) => r.parameter.trim().toLowerCase();
  const next = rows.filter((r) => r.parameter.trim() || r.spec);
  for (const d of dimensions) {
    if (!d.parameter.trim() || number(d.nominal) === null) continue;
    const at = next.findIndex((r) => key(r) === key(d));
    const old = next[at];
    const row: SpecRow = {
      parameter: d.parameter.trim(),
      spec: specText(d),
      ...(limitsOf(d) ?? { min: null, max: null }),
      instrumentId: d.instrumentId || old?.instrumentId || null,
      instrument: d.instrumentId ? d.instrument : (old?.instrument ?? null),
    };
    if (old) next[at] = row;
    else next.push(row);
  }
  return next;
}

/** Dimensions of the drawing: read from the file or typed, checked by a person, then sent to the specifications. */
export function DimensionsField({
  form,
  max,
}: {
  form: UseFormReturn<FieldValues>;
  max: { setup: number; final: number };
}) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'dimensions' });
  const instruments = useLookups().data?.instruments ?? [];
  const drawings = (form.watch('drawings') as Attachment[] | undefined) ?? [];
  const rows = (form.watch('dimensions') as PartDimension[] | undefined) ?? [];
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const drawing = drawings.find((d) => d.id === picked) ?? drawings.at(-1);

  const scan = async () => {
    if (!drawing) return;
    setBusy(true);
    setNote('Opening the drawing');
    try {
      const res = await fetch(`${API_BASE}/files/${drawing.id}`, { credentials: 'include' });
      if (!res.ok) throw new Error('The drawing could not be opened');
      const blob = await res.blob();
      const { parseDimensions, readPages } = await import('../../lib/scan');
      const pages = await readPages(
        new File([blob], drawing.name, { type: blob.type }),
        setNote,
        // CAD files often carry the title block as text but the dimensions as lines, so those pages are read as pictures.
        (text) => parseDimensions([text]).length > 0,
      );
      const known = new Set(rows.map((r) => `${r.parameter}|${number(r.upperTol)}|${number(r.lowerTol)}`));
      const found = parseDimensions(pages).filter((d) => !known.has(`${d.parameter}|${d.upperTol}|${d.lowerTol}`));
      append(formValues({ rows: found }).rows as object[]);
      setNote(
        found.length
          ? `Found ${found.length} possible dimension(s). Check every value against the drawing and remove what is not needed.`
          : 'No new dimensions were found. You can add them by hand.',
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'The drawing could not be read');
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const now = form.getValues('dimensions') as PartDimension[];
    const ready = now.filter((d) => d.parameter.trim() && number(d.nominal) !== null);
    if (!ready.length) return setNote('Enter at least one dimension with its nominal size first.');
    const notes: string[] = [];
    for (const [stage, name] of [
      ['setup', 'setupSpecs'],
      ['final', 'finalSpecs'],
    ] as const) {
      const mine = ready.filter((d) => d.stage === stage || d.stage === 'both');
      if (!mine.length) continue;
      const next = addDimensions(form.getValues(name) as SpecRow[], mine);
      if (next.length > max[stage]) {
        notes.push(`${DIMENSION_STAGE_LABELS[stage]} holds only ${max[stage]} parameters, so nothing was added there`);
        continue;
      }
      form.setValue(name, formValues({ rows: next }).rows, { shouldDirty: true });
      notes.push(`${mine.length} added to ${DIMENSION_STAGE_LABELS[stage]}`);
    }
    setNote(`${notes.join('. ')}. Save the part to keep them.`);
  };

  const inputs: Array<FieldDef & { width: string }> = [
    { name: 'parameter', label: 'Characteristic', placeholder: 'Bore diameter', width: 'min-w-40' },
    { name: 'nominal', label: 'Nominal', step: 'any', width: 'w-24' },
    { name: 'upperTol', label: '+ Tol.', step: 'any', width: 'w-20' },
    { name: 'lowerTol', label: '− Tol.', step: 'any', width: 'w-20' },
    { name: 'unit', label: 'Unit', type: 'select', options: plain(DIMENSION_UNITS), width: 'w-24' },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {drawings.length > 1 ? (
          <Select
            aria-label="Drawing to read"
            className="w-56"
            value={drawing?.id}
            onChange={(e) => setPicked(e.target.value)}
          >
            {drawings.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="button" variant="outline" size="sm" disabled={!drawing || busy} onClick={() => void scan()}>
          <ScanLine aria-hidden="true" /> Read dimensions from drawing
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => append(BLANK)}>
          <Plus aria-hidden="true" /> Add dimension
        </Button>
        {fields.length ? (
          <Button type="button" size="sm" onClick={send}>
            <ArrowRight aria-hidden="true" /> Add to specifications
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {note ?? (drawing ? 'The drawing is read on this computer only.' : 'Attach the drawing above to read it.')}
      </p>
      {fields.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                {inputs.map((c) => (
                  <th key={c.name} className="pb-1 font-medium">
                    {c.label}
                  </th>
                ))}
                <th className="pb-1 font-medium">Min / max</th>
                <th className="w-44 pb-1 font-medium">For</th>
                <th className="pb-1 font-medium">Instrument</th>
                <th className="pb-1 font-medium">Found on</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {fields.map((f, i) => {
                const at = (k: string) => `dimensions.${i}.${k}`;
                const row = rows[i];
                const limits = row && limitsOf(row);
                const error = ['parameter', 'nominal', 'upperTol', 'lowerTol']
                  .map((k) => errorAt(form.formState.errors, at(k)))
                  .find(Boolean);
                return (
                  <tr key={f.id} className="align-top">
                    {inputs.map(({ width, ...c }) => (
                      <td key={c.name} className={`py-0.5 pr-1.5 ${width}`}>
                        <FieldInput form={form} def={{ ...c, name: at(c.name) }} aria-label={`${c.label} ${i + 1}`} />
                        {c.name === 'parameter' && error ? (
                          <p className="text-xs font-medium text-destructive">{error}</p>
                        ) : null}
                      </td>
                    ))}
                    <td className="whitespace-nowrap py-2 pr-1.5 tabular-nums">
                      {limits ? `${limits.min} to ${limits.max}` : 'No tolerance'}
                    </td>
                    <td className="py-0.5 pr-1.5">
                      <FieldInput
                        form={form}
                        def={{
                          name: at('stage'),
                          label: 'For',
                          type: 'select',
                          options: DIMENSION_STAGES.map((s) => ({ value: s, label: DIMENSION_STAGE_LABELS[s] })),
                        }}
                        aria-label={`Used for ${i + 1}`}
                      />
                    </td>
                    <td className="py-0.5 pr-1.5">
                      <Select
                        aria-label={`Instrument for dimension ${i + 1}`}
                        value={row?.instrumentId ?? ''}
                        onChange={(e) => {
                          const next = instruments.find((x) => x.id === e.target.value);
                          form.setValue(at('instrumentId'), e.target.value, { shouldDirty: true });
                          form.setValue(at('instrument'), next ? `${next.code} ${next.name}` : '');
                        }}
                      >
                        <option value="">{instruments.length ? 'Not set' : noneYet('instruments')}</option>
                        {row?.instrumentId && !instruments.some((x) => x.id === row?.instrumentId) ? (
                          <option value={row?.instrumentId}>{row.instrument || 'Saved instrument'}</option>
                        ) : null}
                        {instruments.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.code} · {x.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td
                      className="max-w-40 truncate py-2 pr-1.5 text-xs text-muted-foreground"
                      title={row?.callout ?? ''}
                    >
                      {row?.callout ? `p.${row.page} · ${row.callout}` : 'Typed'}
                    </td>
                    <td className="py-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove dimension ${i + 1}`}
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
      ) : null}
    </div>
  );
}
