import type { InspectionRow, SpecRow } from '../schemas/erp.js';

type Limits = Pick<SpecRow, 'spec' | 'min' | 'max'>;

/** The limits of a specification: MIN/MAX when given, otherwise read from text such as "25 ± 0.2". */
export function limitsOf(row: Limits): { min: number; max: number } | null {
  if (row.min !== null && row.max !== null) return { min: row.min, max: row.max };
  const m = row.spec?.match(/(-?\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  // Rounded, because sums such as 25 + 0.2 pick up floating point dust that would fail a reading on the limit.
  const round = (n: number) => Number(n.toFixed(6));
  return { min: round(Number(m[1]) - Number(m[2])), max: round(Number(m[1]) + Number(m[2])) };
}

export type ReadingResult = 'OK' | 'NG' | '';

/** A reading with digits that is not a number ("25.1.4", "25,1") would pass unjudged, so it is refused. */
export const unreadable = (reading: string, row: Limits): boolean =>
  Boolean(limitsOf(row)) && /\d/.test(reading) && !Number.isFinite(Number(reading.trim()));

/** Judges one reading. Text readings ("No leak") cannot be judged by numbers and stay blank. */
export function judge(reading: string, row: Limits): ReadingResult {
  const limits = limitsOf(row);
  const value = reading.trim();
  if (!limits || !value || !Number.isFinite(Number(value))) return '';
  return Number(value) >= limits.min && Number(value) <= limits.max ? 'OK' : 'NG';
}

/** A row's result: any reading out of limits makes it NG; otherwise what the inspector entered. */
export function rowResult(row: InspectionRow): ReadingResult {
  const judged = row.readings.map((r) => judge(r, row));
  if (judged.includes('NG')) return 'NG';
  if (row.result) return row.result;
  return judged.includes('OK') ? 'OK' : '';
}

export const hasNg = (rows: InspectionRow[]): boolean => rows.some((r) => rowResult(r) === 'NG');

export type CalibrationState = 'untracked' | 'overdue' | 'due_soon' | 'valid';

export function calibrationState(nextDue: string | null, today: string): CalibrationState {
  if (!nextDue) return 'untracked';
  const days = Math.round((Date.parse(nextDue) - Date.parse(today)) / 86_400_000);
  return days < 0 ? 'overdue' : days <= 30 ? 'due_soon' : 'valid';
}

/** Thread gauges need a valid calibration to be used; other instruments only need to be active. */
export function instrumentUsable(i: { status: string; type: string; nextDue: string | null }, today: string): boolean {
  if (i.status !== 'active') return false;
  return i.type !== 'Thread Gauge' || ['valid', 'due_soon'].includes(calibrationState(i.nextDue, today));
}

/** Next calibration date. Month steps stop at the end of a shorter month (31 Jan + 1 month = 28 Feb). */
export function nextCalibration(date: string, cycle: number, unit: 'Days' | 'Months'): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (unit === 'Days') d.setUTCDate(d.getUTCDate() + cycle);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + cycle);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}

/** How many pieces an ordered quantity means. Kilos are turned into pieces with the weight of the part. */
export function piecesOf(qty: number, unit: string, gramsPerPiece: number | null): number {
  const pcs = unit === 'KGS' && gramsPerPiece ? (qty * 1000) / gramsPerPiece : qty;
  return Math.ceil(Number(pcs.toFixed(6)));
}

type Dimension = { nominal: number | null; upperTol: number | null; lowerTol: number | null };
/** MIN and MAX of a drawing dimension with its tolerances. */
export function dimensionLimits(d: Dimension): { min: number; max: number } | null {
  if (d.nominal === null) return null;
  const round = (n: number) => Number(n.toFixed(6));
  return { min: round(d.nominal - (d.lowerTol ?? 0)), max: round(d.nominal + (d.upperTol ?? 0)) };
}

/** Expected weight in kg from pieces and grams per piece. */
export function expectedKg(pcs: number | null, gramsPerPiece: number | null): number | null {
  return pcs && gramsPerPiece ? Number(((pcs * gramsPerPiece) / 1000).toFixed(3)) : null;
}

/** Orders two cells of a table: numbers by value, also inside text, blanks last in either direction. */
export function compareValues(a: string | number | null, b: string | number | null, dir: 'asc' | 'desc'): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const order =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
  return dir === 'asc' ? order : -order;
}
