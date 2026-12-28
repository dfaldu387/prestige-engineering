import { operatorLabel, productionFigures, type ProductionReport } from '@abvigor/shared';
import { formatDay } from '../format';
import { columnName, exportTemplate, readSheets, type CellMap, type Sheet } from './template';

export const weekday = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** Writes a report into the shop's own sheet: one column for each run, with its formulas. */
export function fillProduction(x: Sheet, r: ProductionReport): void {
  x.set('C2', `DAILY PRODUCTION MASTER REPORT - CNC ${r.date.slice(0, 4)}`);
  x.set('B3', formatDay(r.date));
  x.set('E3', weekday(r.date));
  r.runs.forEach((run, i) => {
    const c = columnName(i + 2);
    const f = productionFigures(run);
    x.set(`${c}4`, operatorLabel(run));
    x.set(`${c}6`, run.machine);
    x.set(`${c}8`, run.item);
    x.set(`${c}9`, run.setup);
    x.set(`${c}11`, run.cycleTime);
    x.set(`${c}12`, run.loadingTime);
    x.formula(`${c}13`, `${c}11+${c}12`, f.totalCycle);
    x.formula(`${c}14`, `3600/${c}13`, f.perHour);
    x.set(`${c}15`, run.hours);
    x.set(`${c}16`, run.actual);
    x.formula(`${c}17`, `${c}14*${c}15`, f.target);
    x.formula(`${c}18`, `${c}16/${c}17`, f.rate ?? 0);
    x.set(`${c}19`, run.settingTime);
    x.set(`${c}20`, run.breakdown);
    x.set(`${c}21`, run.noElectricity);
    x.set(`${c}23`, run.otHours);
  });
  for (const [ref, label, note] of [
    ['A24', 'M/C on Generator :', r.generatorNote],
    ['M24', 'No Operator :', r.noOperatorNote],
    ['Y24', 'Setting time :', r.settingNote],
  ] as const)
    x.set(ref, note ? `${label} ${note}` : label);
}

export const exportProduction = (r: ProductionReport) =>
  exportTemplate(
    'production',
    `CNC Production Report ${formatDay(r.date)}.xlsx`,
    (x) => fillProduction(x, r),
    formatDay(r.date),
  );

/** What the entry form holds: everything as typed text. */
export interface ProductionDraft {
  date: string;
  generatorNote: string;
  noOperatorNote: string;
  settingNote: string;
  runs: Array<Record<string, string | boolean>>;
}

const plainText = (v: string | undefined) => (v ?? '').replace(/\s+/g, ' ').trim();
const key = (v: string | undefined) =>
  plainText(v)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
/** Excel keeps 32.7 as 32.700000000000003; the sheet is written with two decimals at most. */
const numberText = (v: string | undefined) => {
  const t = plainText(v);
  return t && Number.isFinite(Number(t)) ? String(Number(Number(t).toFixed(2))) : t;
};

function dayOf(v: string | undefined): string {
  const t = plainText(v);
  const written = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (written) return `${written[3]}-${written[2]!.padStart(2, '0')}-${written[1]!.padStart(2, '0')}`;
  const serial = Number(t);
  return serial > 40_000 && serial < 80_000
    ? new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10)
    : '';
}

function draftFrom(cells: CellMap): ProductionDraft | null {
  const rows = [...new Set([...cells.keys()].map((ref) => Number(ref.replace(/\D/g, ''))))].sort((a, b) => a - b);
  const rowOf = (...labels: string[]) => rows.find((r) => labels.includes(key(cells.get(`A${r}`))));
  const name = rowOf('name');
  const machine = rowOf('machinenumber', 'machineno');
  const actual = rowOf('actualproduction');
  if (!name || !machine || !actual) return null;
  const at = {
    item: rowOf('itemname'),
    setup: rowOf('setupname'),
    cycleTime: rowOf('cycletime'),
    loadingTime: rowOf('loadingunloading'),
    hours: rowOf('totalhours'),
    actual,
    settingTime: rowOf('settingtime'),
    breakdown: rowOf('mcbreakdown'),
    noElectricity: rowOf('noelectricity'),
  };
  const footer = rows.find((r) => key(cells.get(`A${r}`)).startsWith('mcongenerator'));
  const columns = Array.from({ length: 60 }, (_, i) => columnName(i + 2));
  // The overtime line has no label on the sheet: it is the line with figures between the lost hours and the notes.
  const last = at.noElectricity ?? actual;
  const otHours = rows.find(
    (r) => r > last && r < (footer ?? Infinity) && columns.some((c) => plainText(cells.get(`${c}${r}`))),
  );
  const date = rowOf('date');
  const note = (label: string) => {
    const found = [...cells].find(([ref, v]) => ref.endsWith(String(footer)) && key(v).startsWith(label))?.[1];
    return plainText(found?.split(':').slice(1).join(':'));
  };
  const get = (c: string, r: number | undefined) => (r ? cells.get(`${c}${r}`) : undefined);
  const runs = columns
    .filter((c) => [name, machine, actual].some((r) => plainText(get(c, r))))
    .map((c) => {
      const operator = plainText(get(c, name));
      return {
        operator: operator.replace(/[\s-]*\bOT$/i, ''),
        isOt: /\bOT$/i.test(operator),
        machine: plainText(get(c, machine)),
        item: plainText(get(c, at.item)),
        setup: plainText(get(c, at.setup)),
        cycleTime: numberText(get(c, at.cycleTime)),
        loadingTime: numberText(get(c, at.loadingTime)),
        hours: numberText(get(c, at.hours)),
        actual: numberText(get(c, actual)),
        settingTime: numberText(get(c, at.settingTime)),
        breakdown: numberText(get(c, at.breakdown)),
        noElectricity: numberText(get(c, at.noElectricity)),
        otHours: numberText(get(c, otHours)),
      };
    });
  return {
    date: dayOf(['B', 'C'].map((c) => cells.get(`${c}${date}`)).find(plainText)),
    generatorNote: footer ? note('mcongenerator') : '',
    noOperatorNote: footer ? note('nooperator') : '',
    settingNote: footer ? note('settingtime') : '',
    runs,
  };
}

/** Reads the shop's own workbook. A workbook with a sheet for each day gives its first filled sheet. */
export async function readProduction(data: ArrayBuffer): Promise<ProductionDraft> {
  for (const cells of await readSheets(data)) {
    const draft = draftFrom(cells);
    if (draft?.runs.length) return draft;
  }
  throw new Error('This is not a daily production report. Choose the Excel file with the machine-wise CNC report.');
}
