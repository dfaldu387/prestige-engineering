import type { ProductionRun } from '../types/erp.js';

/** Columns on the shop's sheet. */
export const MAX_PRODUCTION_RUNS = 30;

type Timing = Pick<ProductionRun, 'cycleTime' | 'loadingTime' | 'hours' | 'actual'>;

/** The worked-out lines of the paper report. Nothing is rounded here, so results match the shop's workbook. */
export function productionFigures(run: Timing) {
  const totalCycle = run.cycleTime + (run.loadingTime ?? 0);
  const perHour = totalCycle > 0 ? 3600 / totalCycle : 0;
  const target = perHour * run.hours;
  return { totalCycle, perHour, target, rate: target > 0 ? run.actual / target : null };
}

/** Colours of the shop's workbook: green from 95 %, yellow from 90 %, red below. */
export type ProductionBand = 'good' | 'fair' | 'low';
export const productionBand = (rate: number): ProductionBand => (rate >= 0.95 ? 'good' : rate >= 0.9 ? 'fair' : 'low');

export function productionTotals(runs: Array<Timing & Pick<ProductionRun, 'otHours'>>) {
  const sum = (value: (r: (typeof runs)[number]) => number) => runs.reduce((n, r) => n + value(r), 0);
  const actual = sum((r) => r.actual);
  const target = sum((r) => productionFigures(r).target);
  return {
    actual,
    target,
    rate: target > 0 ? actual / target : null,
    hours: sum((r) => r.hours),
    otHours: sum((r) => r.otHours ?? 0),
  };
}

/** The sheet marks overtime in the name, e.g. "Name-OT". */
export const operatorLabel = (r: Pick<ProductionRun, 'operator' | 'isOt'>) => `${r.operator}${r.isOt ? '-OT' : ''}`;
