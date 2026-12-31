import type { CSSProperties, ReactNode } from 'react';
import {
  operatorLabel,
  productionBand,
  productionFigures,
  type ProductionReport,
  type ProductionRun,
} from '@abvigor/shared';
import { weekday } from '../../lib/excel/production';
import { formatDay } from '../../lib/format';
import { FONTS, Paper, fit, wrap } from './paper';

/** The printed sheet always has at least this many columns. */
const COLUMNS = 27;
const LABEL = 48;
const WIDTH = 813;
const BAND = { good: '#93c47d', fair: '#ffd966', low: '#ea9999' };
const BAR = '4.5pt solid #00b0f0';
const THIN = '0.6pt solid #000';
/** Name cells are coloured by their place on the sheet. */
const nameColor = (i: number) => (i < 2 ? '#f8cbad' : i < 8 ? '#a9d08e' : i < 13 ? '#b4c6e7' : '#c6e0b4');

const fixed = (n: number | null) => (n === null ? '' : n.toFixed(2));
const short = (n: number | null) => (n === null ? '' : String(Number(n.toFixed(2))));

/** The coloured daily master report, one column for each machine run. */
export function MasterReportPaper({ report }: { report: ProductionReport }) {
  const columns = Math.max(COLUMNS, report.runs.length);
  const width = (WIDTH - LABEL) / columns;
  const slots: Array<ProductionRun | null> = Array.from({ length: columns }, (_, i) => report.runs[i] ?? null);
  const td = (extra: CSSProperties = {}): CSSProperties => ({ border: THIN, ...extra });
  const row = (
    label: ReactNode,
    value: (r: ProductionRun, i: number) => ReactNode,
    { height = 24, bar = false, bold = false, size = 6.3 } = {},
  ) => (
    <tr style={{ height: `${height}pt` }}>
      <th scope="row" style={td({ fontWeight: 700, fontSize: '6pt', borderBottom: bar ? BAR : THIN })}>
        {label}
      </th>
      {slots.map((r, i) => (
        <td key={i} style={td({ fontWeight: bold ? 700 : 400, fontSize: `${size}pt`, borderBottom: bar ? BAR : THIN })}>
          {r ? value(r, i) : null}
        </td>
      ))}
    </tr>
  );
  const item = (r: ProductionRun) => {
    // The longest word decides the size, so that no word is broken.
    const size = Math.min(...r.item.split(/\s+/).map((word) => fit(word, width - 3, 4.9, 'sans', true)));
    return wrap(r.item, width - 2, size, 'sans', true).map((t, i) => (
      <div key={i} style={{ whiteSpace: 'nowrap', fontSize: `${size}pt`, lineHeight: 1.15 }}>
        {t}
      </div>
    ));
  };
  const nameSize = Math.min(7, ...report.runs.map((r) => fit(operatorLabel(r), width - 2, 7, 'sans', true)));
  const f = productionFigures;
  return (
    <Paper wide>
      <div
        style={{
          position: 'absolute',
          left: '14pt',
          top: '26pt',
          width: `${WIDTH}pt`,
          border: '1pt solid #000',
          fontFamily: `Calibri, ${FONTS.sans.family}`,
          lineHeight: 1.1,
        }}
      >
        <div style={{ display: 'flex', height: '42pt', borderBottom: THIN }}>
          <div style={{ width: `${LABEL + 2 * width}pt`, borderRight: THIN, padding: '3pt 5pt' }}>
            <img src="/abvigor-logo.png" alt="AB Vigor Precision LLP" style={{ height: '36pt', maxWidth: '100%' }} />
          </div>
          <div style={{ flex: 1, textAlign: 'center', fontWeight: 700, fontSize: '12pt' }}>
            <div style={{ height: '21pt', lineHeight: '21pt', borderBottom: THIN }}>AB VIGOR PRECISION LLP</div>
            <div style={{ lineHeight: '21pt' }}>DAILY PRODUCTION MASTER REPORT - CNC {report.date.slice(0, 4)}</div>
          </div>
        </div>
        <div style={{ height: '5pt', borderBottom: THIN }} />
        <div style={{ display: 'flex', height: '15pt', lineHeight: '15pt', textAlign: 'center', fontWeight: 700 }}>
          {(
            [
              ['DATE :', LABEL, 7.5],
              [formatDay(report.date), 2 * width, 8.5],
              ['DAY :', width, 7.5],
              [weekday(report.date), 2 * width, 8.5],
            ] as const
          ).map(([text, w, size]) => (
            <div key={text} style={{ width: `${w}pt`, fontSize: `${size}pt`, borderRight: THIN }}>
              {text}
            </div>
          ))}
        </div>
        <table style={{ width: '100%' }}>
          <colgroup>
            <col style={{ width: `${LABEL}pt` }} />
            {slots.map((_, i) => (
              <col key={i} />
            ))}
          </colgroup>
          <tbody>
            <tr style={{ height: '27pt' }}>
              <th scope="row" style={td({ fontWeight: 700, fontSize: '6pt', borderBottom: BAR })}>
                Name
              </th>
              {slots.map((r, i) => (
                <td
                  key={i}
                  style={td({
                    background: nameColor(i),
                    borderBottom: BAR,
                    color: '#f00',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    fontSize: `${nameSize}pt`,
                  })}
                >
                  {r ? operatorLabel(r) : null}
                </td>
              ))}
            </tr>
            {row('Machine Number', (r) => r.machine, { bar: true, bold: true, height: 27 })}
            {row('ITEM NAME', item, { bold: true, height: 27 })}
            {row('Setup Name', (r) => r.setup, { bar: true, height: 27, size: 5.8 })}
            {row('Cycle Time', (r) => short(r.cycleTime))}
            {row('Loading Unloading', (r) => short(r.loadingTime))}
            {row('Total Cycle Time', (r) => short(f(r).totalCycle))}
            {row(
              <>
                Per Hours Pc
                <div style={{ fontSize: '3.6pt' }}>(3600 Sec / Total Cycle Time)</div>
              </>,
              (r) => fixed(f(r).perHour),
            )}
            {row('Total Hours', (r) => fixed(r.hours))}
            {row('Actual Production', (r) => r.actual)}
            {row('100% Production', (r) => Math.round(f(r).target))}
            <tr style={{ height: '24pt' }}>
              <th scope="row" style={td({ fontWeight: 700, fontSize: '6pt' })}>
                Production In %
              </th>
              {slots.map((r, i) => {
                const rate = r && f(r).rate;
                return (
                  <td
                    key={i}
                    style={td({
                      background: rate === null ? '#a9d08e' : BAND[productionBand(rate)],
                      color: '#900',
                      fontSize: '6pt',
                    })}
                  >
                    {rate === null ? null : `${(rate * 100).toFixed(2)}%`}
                  </td>
                );
              })}
            </tr>
            {row('Setting Time', (r) => fixed(r.settingTime))}
            {row('M/C Breakdown', (r) => fixed(r.breakdown))}
            {row('No Electricity', (r) => fixed(r.noElectricity), { bar: true, height: 27 })}
            <tr style={{ height: '14pt', background: '#ff0', fontWeight: 700, fontSize: '6.3pt' }}>
              <td style={td()} />
              {slots.map((r, i) => (
                <td key={i} style={td()}>
                  {r ? fixed(r.otHours) : null}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <div style={{ height: '6pt', borderBottom: THIN }} />
        <div style={{ display: 'flex', textAlign: 'center', fontSize: '6.3pt' }}>
          {(
            [
              ['M/C on Generator :', report.generatorNote],
              ['No Operator :', report.noOperatorNote],
              ['Setting time :', report.settingNote],
            ] as const
          ).map(([label, note], i) => (
            <div key={label} style={{ flex: 1, borderLeft: i ? THIN : 0 }}>
              <div style={{ lineHeight: '9.5pt', borderBottom: THIN, fontWeight: 700 }}>{label}</div>
              <div style={{ minHeight: '9.5pt', maxHeight: '28pt', overflow: 'hidden', padding: '1pt 3pt' }}>
                {note}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Paper>
  );
}
