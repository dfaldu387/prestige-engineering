import type { ReactNode } from 'react';
import {
  operatorLabel,
  productionBand,
  productionFigures,
  type ProductionBand,
  type ProductionReport,
  type ProductionRun,
} from '@abvigor/shared';
import { weekday } from '../../lib/excel/production';
import { formatDay } from '../../lib/format';
import { cn } from '../../lib/utils';

/** The colours of the shop's workbook. */
export const BAND: Record<ProductionBand, string> = {
  good: 'bg-[#93C47D] text-black',
  fair: 'bg-[#FFE599] text-black',
  low: 'bg-[#F4A6B7] text-black',
};

export const percent = (rate: number) => `${(rate * 100).toFixed(2)}%`;
const fixed = (n: number | null) => (n === null ? '' : n.toFixed(2));
const plain = (n: number | null) => (n === null ? '' : String(Number(n.toFixed(2))));
const figure = (run: ProductionRun) => productionFigures(run);

const LINES: Array<[label: ReactNode, value: (r: ProductionRun) => ReactNode, className?: string]> = [
  ['Machine Number', (r) => r.machine, 'font-semibold'],
  ['ITEM NAME', (r) => r.item, 'min-w-24 text-xs'],
  ['Setup Name', (r) => r.setup, 'border-b-4 border-b-[#2E86C1]'],
  ['Cycle Time', (r) => plain(r.cycleTime)],
  ['Loading Unloading', (r) => plain(r.loadingTime)],
  ['Total Cycle Time', (r) => plain(figure(r).totalCycle)],
  [
    <>
      Per Hours Pcs <span className="block text-[0.65rem] font-normal">(3600 Sec / Total Cycle Time)</span>
    </>,
    (r) => fixed(figure(r).perHour),
  ],
  ['Total Hours', (r) => fixed(r.hours)],
  ['Actual Production', (r) => r.actual, 'font-semibold'],
  ['100% Production', (r) => Math.round(figure(r).target)],
];
const LOST: typeof LINES = [
  ['Setting Time', (r) => fixed(r.settingTime)],
  ['M/C Breakdown', (r) => fixed(r.breakdown)],
  ['No Electricity', (r) => fixed(r.noElectricity), 'border-b-4 border-b-[#2E86C1]'],
];

const CELL = 'border border-border px-2 py-1.5';
const HEAD = `${CELL} sticky left-0 z-10 w-36 min-w-36 bg-card text-left font-semibold`;

/** The daily report as AB Vigor prints it: one column for each operator on a machine. */
export function ProductionSheet({ report }: { report: ProductionReport }) {
  const line = ([label, value, className]: (typeof LINES)[number], i: number) => (
    <tr key={i}>
      <th scope="row" className={cn(HEAD, className?.includes('border-b-4') && 'border-b-4 border-b-[#2E86C1]')}>
        {label}
      </th>
      {report.runs.map((r, k) => (
        <td key={k} className={cn(CELL, className)}>
          {value(r)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="production-sheet">
      <div className="flex items-center gap-4 border-b border-border px-4 py-3">
        <img src="/abvigor-logo.png" alt="AB Vigor Precision LLP" className="h-10 w-auto dark:rounded dark:bg-white" />
        <div className="flex-1 text-center">
          <p className="font-semibold">AB VIGOR PRECISION LLP</p>
          <p className="font-semibold">DAILY PRODUCTION MASTER REPORT - CNC {report.date.slice(0, 4)}</p>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-2 text-sm">
          <dt className="text-muted-foreground">Date</dt>
          <dd className="font-semibold">{formatDay(report.date)}</dd>
          <dt className="text-muted-foreground">Day</dt>
          <dd className="font-semibold">{weekday(report.date)}</dd>
        </dl>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-sm tabular-nums">
          <caption className="sr-only">Production of {formatDay(report.date)}, one column for each machine run</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD, 'border-b-4 border-b-[#2E86C1]')}>
                Name
              </th>
              {report.runs.map((r, k) => (
                <th
                  key={k}
                  scope="col"
                  className={cn(
                    CELL,
                    'whitespace-nowrap border-b-4 border-b-[#2E86C1] font-semibold',
                    r.isOt ? 'bg-[#D6E4F5] text-[#8f2f3a]' : 'bg-[#D9EAD3] text-[#8f2f3a]',
                  )}
                >
                  {operatorLabel(r)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LINES.map(line)}
            <tr>
              <th scope="row" className={HEAD}>
                Production In %
              </th>
              {report.runs.map((r, k) => {
                const rate = figure(r).rate;
                return (
                  <td key={k} className={cn(CELL, 'font-semibold', rate !== null && BAND[productionBand(rate)])}>
                    {rate === null ? '' : percent(rate)}
                  </td>
                );
              })}
            </tr>
            {LOST.map(line)}
            <tr>
              <th scope="row" className={cn(HEAD, 'bg-[#FFD966] text-black')}>
                OT Hours
              </th>
              {report.runs.map((r, k) => (
                <td key={k} className={cn(CELL, 'bg-[#FFD966] font-semibold text-black')}>
                  {fixed(r.otHours)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <dl className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-3">
        {(
          [
            ['M/C on Generator', report.generatorNote],
            ['No Operator', report.noOperatorNote],
            ['Setting time', report.settingNote],
          ] as const
        ).map(([label, note]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-muted-foreground">{label}:</dt>
            <dd className="font-medium">{note ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
