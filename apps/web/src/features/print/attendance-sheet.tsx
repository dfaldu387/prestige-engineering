import type { CSSProperties, ReactNode } from 'react';
import type { AttendanceRow, RosterEmployee } from '@abvigor/shared';
import { formatDay } from '../../lib/format';
import { FONTS, Paper, fit } from './paper';

const PER_PAGE = 10;
const BLUE = '#8ea9db';
const PALE = '#b4c6e7';
const ORANGE = '#f4b084';
const GREEN = '#92d050';
const EDGE = '1.2pt solid #000';
const THIN = '0.5pt solid #000';
const LABEL = 38;
const NAME = 66;
const DAY = 16.6;
const GAP = 4;
const ROW = 10.7;

const cell = (extra: CSSProperties = {}): CSSProperties => ({ border: THIN, ...extra });
/** Shown as the shop writes it: 10.5, 262.5, 0. */
const hours = (n: number) => String(Number(n.toFixed(2)));

function Block({ left, top, rows }: { left: number; top: number; rows: ReactNode[][] }) {
  return (
    <table style={{ position: 'absolute', left: `${left}pt`, top: `${top}pt`, border: EDGE, fontWeight: 700 }}>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} style={{ height: '9pt' }}>
            {r}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The monthly attendance sheet: four lines for each person, ten people on a page. */
export function AttendancePaper({
  month,
  people,
  rows,
}: {
  month: string;
  people: RosterEmployee[];
  rows: AttendanceRow[];
}) {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const days = Array.from({ length: count }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    // Wednesday is the weekly holiday.
    return { date, no: date.slice(8), off: weekday === 3, name: 'SUN MON TUE WED THU FRI SAT'.split(' ')[weekday]! };
  });
  const marked = new Map(rows.map((r) => [`${r.employeeId} ${r.date}`, r]));
  const pages = Array.from({ length: Math.max(1, Math.ceil(people.length / PER_PAGE)) }, (_, p) =>
    people.slice(p * PER_PAGE, (p + 1) * PER_PAGE),
  );
  const box = (width: number, background: string, text: string) => (
    <td key={text + width} style={{ ...cell({ background }), width: `${width}pt` }}>
      {text}
    </td>
  );
  const gap = (span: number) => <td rowSpan={span} style={{ border: 0, borderInline: EDGE }} />;

  return pages.map((page, p) => (
    <Paper key={p} wide>
      <div style={{ fontFamily: `Calibri, ${FONTS.sans.family}`, fontSize: '6.5pt', lineHeight: 1.1 }}>
        <Block
          left={48}
          top={20}
          rows={[
            [
              box(38, PALE, 'MONTH'),
              box(
                66,
                BLUE,
                new Date(`${month}-01T00:00:00Z`)
                  .toLocaleString('en', { month: 'long', timeZone: 'UTC' })
                  .toUpperCase(),
              ),
            ],
            [box(38, PALE, 'YEAR'), box(66, BLUE, String(year))],
          ]}
        />
        <Block
          left={48}
          top={42}
          rows={[
            [
              box(38, ORANGE, formatDay(days[0]!.date)),
              box(66, ORANGE, 'TO'),
              box(56, ORANGE, formatDay(days.at(-1)!.date)),
            ],
          ]}
        />
        <Block
          left={270}
          top={33}
          rows={[
            ['PRESENT', 'ABSENT', 'LEAVE', 'HALF DAY', 'TIFFIN'].map((t) => box(36, ORANGE, t)),
            ['P', 'A', 'L', 'HD', 'T'].map((t) => box(36, ORANGE, t)),
          ]}
        />
        <table style={{ position: 'absolute', left: '26pt', top: '56pt', border: EDGE }}>
          <colgroup>
            {[22, LABEL, NAME, GAP, ...days.map(() => DAY), GAP, 26, 26, 26, 26, GAP, 34].map((w, i) => (
              <col key={i} style={{ width: `${w}pt` }} />
            ))}
          </colgroup>
          <tbody>
            <tr style={{ height: '18pt', fontWeight: 700 }}>
              <td rowSpan={2} style={cell()}>
                SR.NO
              </td>
              <td rowSpan={2} colSpan={2} style={cell({ background: '#ff0', fontWeight: 400, fontSize: '7.5pt' })}>
                NAME
              </td>
              {gap(2)}
              {days.map((d) => (
                <td key={d.no} style={cell({ background: d.off ? GREEN : undefined })}>
                  <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontSize: '6pt' }}>
                    {d.name}
                  </span>
                </td>
              ))}
              {gap(2)}
              <td colSpan={4} style={cell({ fontWeight: 400 })}>
                SUB - TOTAL
              </td>
              {gap(2)}
              <td rowSpan={2} style={cell({ fontWeight: 400 })}>
                FINAL HOUR TOTAL
              </td>
            </tr>
            <tr style={{ height: '10pt', borderBottom: EDGE }}>
              {days.map((d) => (
                <td key={d.no} style={cell({ background: d.off ? GREEN : BLUE })}>
                  {d.no}
                </td>
              ))}
              {['PRESENT', 'ABSENT', 'LEAVE', 'TIFFIN'].map((t) => (
                <td key={t} style={cell({ fontSize: '5.6pt' })}>
                  {t}
                </td>
              ))}
            </tr>
          </tbody>
          {page.map((e, i) => {
            const of = days.map((d) => marked.get(`${e.id} ${d.date}`));
            const status = (code: string) => of.filter((r) => r?.status === code).length;
            const sum = (value: (r: AttendanceRow) => number | null) =>
              of.reduce((n, r) => n + (r ? (value(r) ?? 0) : 0), 0);
            const present = status('P') + status('HD') / 2;
            const ot1 = sum((r) => r.ot1);
            const ot2 = sum((r) => r.ot2);
            const tiffin = of.filter((r) => r?.tiffin).length;
            const daily = (value: (r: AttendanceRow) => ReactNode) =>
              days.map((d, k) => (
                <td key={d.no} style={cell({ background: d.off ? GREEN : undefined })}>
                  {of[k]?.status ? value(of[k]) : null}
                </td>
              ));
            const row = { height: `${ROW}pt` };
            const tag = (background: string | undefined, text: string, extra: CSSProperties = {}) => (
              <td style={cell({ background, ...extra, fontSize: `${fit(text, LABEL - 3, 6)}pt` })}>{text}</td>
            );
            return (
              <tbody key={e.id} style={{ borderBottom: EDGE }}>
                <tr style={row}>
                  <td rowSpan={4} style={cell()}>
                    {p * PER_PAGE + i + 1}
                  </td>
                  <td
                    colSpan={2}
                    style={cell({
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      fontSize: `${fit(e.name, 98, 6.8, 'sans', true)}pt`,
                    })}
                  >
                    {e.name}
                  </td>
                  {gap(4)}
                  {daily((r) => r.status)}
                  {gap(4)}
                  <td style={cell()}>{hours(present)}</td>
                  <td style={cell()}>{status('A')}</td>
                  <td style={cell()}>{status('L')}</td>
                  <td style={cell()} />
                  {gap(4)}
                  <td rowSpan={4} style={cell()}>
                    {/* Without the length of a day the hours cannot be known. */}
                    {e.shiftHours === null && present ? '' : hours(present * (e.shiftHours ?? 0) + ot1 + ot2)}
                  </td>
                </tr>
                <tr style={row}>
                  {tag('#00b0f0', (e.department ?? '').toUpperCase())}
                  <td style={cell()}>OT 1</td>
                  {daily((r) => (r.ot1 ?? 0).toFixed(2))}
                  <td colSpan={4} style={cell()}>
                    {hours(ot1)}
                  </td>
                </tr>
                <tr style={row}>
                  {tag('#9bc2e6', e.cardNo ?? '')}
                  <td style={cell()}>OT 2</td>
                  {daily((r) => (r.ot2 ?? 0).toFixed(2))}
                  <td colSpan={4} style={cell()}>
                    {hours(ot2)}
                  </td>
                </tr>
                <tr style={row}>
                  {tag(undefined, e.shiftHours ? `SHIFT HOURS ${e.shiftHours.toFixed(1)}` : '', {
                    color: '#f00',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                  })}
                  <td style={cell()}>TIFFIN</td>
                  {daily((r) => (r.tiffin ? 'T' : '-'))}
                  <td colSpan={4} style={cell()}>
                    {tiffin}
                  </td>
                </tr>
              </tbody>
            );
          })}
        </table>
      </div>
    </Paper>
  ));
}
