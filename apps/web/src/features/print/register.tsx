import type { ReactNode } from 'react';
import type { Attachment, Jobwork } from '@abvigor/shared';
import { API_BASE } from '../../lib/api';
import { formatDay } from '../../lib/format';
import { FONTS, Paper, paginate, wrap } from './paper';

const THIN = '0.7pt solid #000';
const SIZE = 5.6;

/** Photographs of the challan, small as on the shop's register. */
const photos = (files: Attachment[]) =>
  files.length
    ? files.map((f) =>
        /\.pdf$/i.test(f.name) ? (
          <span key={f.id}>PDF </span>
        ) : (
          <img
            key={f.id}
            src={`${API_BASE}/files/${f.id}`}
            alt=""
            style={{ display: 'inline-block', height: '11pt', maxWidth: '100%' }}
          />
        ),
      )
    : 'NA';

const back = (w: Jobwork) => w.receipts.length > 0;
const joined = (list: Array<string | null>) => [...new Set(list.filter(Boolean))].join(', ');

/** Heading, width, value and whether the shop prints it in red. */
const COLUMNS: Array<[head: string, width: number, value: (w: Jobwork) => ReactNode, red?: boolean]> = [
  ['OUTW. DATE', 38, (w) => formatDay(w.outDate)],
  // Several items sent on one paper challan are kept as "3/12/26 #2".
  ['OUTW. CH. NO.', 37, (w) => w.challanNo.replace(/ #\d+$/, '')],
  ['PARTY NAME', 74, (w) => w.processorName],
  ['PART NAME', 78, (w) => w.partName],
  // A part without a number of its own is kept under its name.
  ['PART CODE', 42, (w) => (w.partNo.toLowerCase() === w.partName.toLowerCase() ? 'NA' : w.partNo)],
  ['OUTW. PROSSES', 62, (w) => w.process],
  ['OUTW. CO. PCS', 30, (w) => w.outPcs],
  ['OUTW. CO. KGS', 32, (w) => w.outKgs ?? 0],
  ['BAG/ CARETS/ BOX', 36, (w) => w.packing ?? 'NA'],
  ['OUTW. CHALAN IAMGE', 34, (w) => photos(w.attachments)],
  ['IN.W. DATE', 38, (w) => (back(w) ? formatDay(w.receipts.at(-1)!.date) : 'NA')],
  ['IN.W. CH. NO.', 38, (w) => joined(w.receipts.map((r) => r.challanNo)) || 'NA'],
  ['IN.W. CO. PCS', 30, (w) => (back(w) ? w.inPcs : 'NA')],
  ['IN.W. CO. KGS', 32, (w) => (back(w) ? w.inKgs : 'NA')],
  ['IN.WO OUT WO. PCS', 32, (w) => (back(w) ? w.inPcs - w.outPcs : 'NA'), true],
  ['IN.WO OUT WO. KGS', 32, (w) => (back(w) ? Number((w.inKgs - (w.outKgs ?? 0)).toFixed(3)) : 'NA'), true],
  ['IN.W. CHALAN IAMGE', 34, (w) => photos(w.receipts.flatMap((r) => r.attachments))],
  ['BILL (YES-NO)', 26, (w) => (w.invoiceReceived || w.invoiceNo ? 'YES' : 'NO')],
  [
    'REMARK',
    52,
    (w) => {
      const by = joined([w.checkedBy, ...w.receipts.map((r) => r.checkedBy)]);
      return by ? `COUNTING BY : ${by}` : '';
    },
    true,
  ],
];
const NO = 20;
const TOTAL = COLUMNS.reduce((n, [, w]) => n + w, NO);
const SCALE = 805 / TOTAL;

/** The inward and outward register of material sent for jobwork. */
export function RegisterPaper({ rows }: { rows: Jobwork[] }) {
  const lines = (w: Jobwork) =>
    Math.max(
      ...COLUMNS.map(([, width, value]) => {
        const v = value(w);
        return typeof v === 'string' ? wrap(v, width * SCALE - 4, SIZE).length : 1;
      }),
    );
  const height = (w: Jobwork) => Math.max(13.5, lines(w) * SIZE * 1.15 + 3);
  const numbered = rows.map((w, i) => ({ w, no: i + 1 }));
  const pages = paginate(numbered, ({ w }) => height(w), 594 - 36 - 58);
  return pages.map((page, n) => (
    <Paper key={n} wide>
      <table
        style={{
          position: 'absolute',
          left: '18pt',
          top: '18pt',
          width: '805pt',
          fontFamily: `Roboto, ${FONTS.sans.family}`,
          fontSize: `${SIZE}pt`,
          lineHeight: 1.15,
        }}
      >
        <colgroup>
          {[NO, ...COLUMNS.map(([, w]) => w)].map((w, i) => (
            <col key={i} style={{ width: `${w * SCALE}pt` }} />
          ))}
        </colgroup>
        <thead>
          <tr style={{ height: '18pt' }}>
            <th
              colSpan={20}
              style={{ border: THIN, background: '#1b4f72', color: '#fff', fontSize: '10pt', fontWeight: 700 }}
            >
              AB VIGOR PRECISION LLP
            </th>
          </tr>
          <tr style={{ height: '16pt' }}>
            <th colSpan={20} style={{ border: THIN, background: '#d6eaf8', fontSize: '9pt' }}>
              INWORD OUTWORD RECORD
            </th>
          </tr>
          <tr style={{ height: '22pt', background: '#92d050' }}>
            <th style={{ border: THIN }}>NO</th>
            {COLUMNS.map(([head, , , red]) => (
              <th key={head} style={{ border: THIN, color: red ? '#f00' : undefined }}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page.map(({ w, no }) => (
            <tr key={w.id} style={{ height: `${height(w)}pt` }}>
              <td style={{ border: THIN }}>{no}</td>
              {COLUMNS.map(([head, , value, red]) => (
                <td key={head} style={{ border: THIN, color: red ? '#f00' : undefined, overflowWrap: 'anywhere' }}>
                  {value(w)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Paper>
  ));
}
