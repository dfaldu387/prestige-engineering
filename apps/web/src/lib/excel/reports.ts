import {
  INSPECTIONS,
  PIPE_CHECKS,
  type AttendanceRow,
  type Inspection,
  type Jobwork,
  type RosterEmployee,
} from '@abvigor/shared';
import { formatDay } from '../format';
import { columnName, excelDate, exportTemplate, type Sheet } from './template';

const s = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const letter = (from: string, offset: number) => String.fromCharCode(from.charCodeAt(0) + offset);
/** Typed on the report when the lot differs from the part master. */
const gradeOf = (r: Inspection) => s(r.details.grade || r.grade);
const limits = (r: Inspection['rows'][number]) => s(r.spec) || (r.min !== null ? `${r.min} to ${s(r.max)}` : '');

/** The receiving and cutting forms carry two copies on one page; both are filled. */
function receiving(x: Sheet, r: Inspection) {
  for (const [head, first, foot] of [
    [2, 6, 12],
    [16, 20, 26],
  ] as const) {
    x.set(`A${head}`, `SUPPLIER : ${s(r.supplierName)}`);
    x.set(`D${head}`, `LOT QTY. : ${s(r.lotQty)}`);
    x.set(`J${head}`, `DATE : ${formatDay(r.date)}`);
    x.set(`A${head + 1}`, `PART NO. & NAME : ${r.partNo}  ${r.partName}`);
    x.set(`D${head + 1}`, `HEAT NO. : ${s(r.heatNo)}`);
    x.set(`J${head + 1}`, `MATERIAL GRADE : ${gradeOf(r)}`);
    r.rows.slice(0, 6).forEach((row, i) => {
      x.set(`A${first + i}`, i + 1);
      x.set(`B${first + i}`, row.parameter);
      x.set(`C${first + i}`, limits(row));
      row.readings.slice(0, 10).forEach((v, k) => x.reading(`${letter('D', k)}${first + i}`, v));
    });
    x.set(`A${foot}`, `Remarks : ${s(r.remarks)}`);
    x.set(`A${foot + 2}`, `Prepared By : ${s(r.inspectedBy)}`);
    x.set(`E${foot + 2}`, `Approved By : ${s(r.approvedBy)}`);
  }
}

function cutting(x: Sheet, r: Inspection) {
  for (const [head, first, foot] of [
    [2, 6, 10],
    [13, 17, 21],
  ] as const) {
    x.set(`A${head}`, `Part Name : ${r.partName}`);
    x.set(`I${head}`, `M/C Name & No : ${s(r.machine)}`);
    x.set(`P${head}`, `Date : ${formatDay(r.date)}`);
    x.set(`A${head + 1}`, `Part No : ${r.partNo}`);
    x.set(`I${head + 1}`, `Operator Name : ${s(r.operator)}`);
    x.set(`P${head + 1}`, `Material Grade : ${gradeOf(r)}`);
    r.rows.slice(0, 4).forEach((row, i) => {
      x.set(`A${first + i}`, i + 1);
      x.set(`B${first + i}`, row.parameter);
      x.set(`D${first + i}`, limits(row));
      x.set(`G${first + i}`, row.instrument);
      // Column M is the lunch break.
      row.readings.slice(0, 10).forEach((v, k) => x.reading(`${letter('I', k + (k >= 4 ? 1 : 0))}${first + i}`, v));
    });
    x.set(`A${foot}`, `Note: ${s(r.remarks)}`);
    x.set(`N${foot}`, `Inspected By: ${s(r.inspectedBy)}`);
  }
}

function setup(x: Sheet, r: Inspection) {
  x.set('B3', `M/C No : ${s(r.machine)}`);
  x.set('K3', `Part Name : ${r.partName}`);
  x.set('T3', `Date : ${formatDay(r.date)}`);
  x.set('B4', `Operator : ${s(r.operator)}`);
  x.set('K4', `Part No. : ${r.partNo}`);
  x.set('T4', `Shift : ${s(r.shift)}`);
  for (let i = 0; i < 12; i++) {
    const row = r.rows[i];
    const n = 7 + i;
    x.set(`B${n}`, i + 1);
    x.set(`C${n}`, row ? `${row.parameter}${row.result ? ` [${row.result}]` : ''}` : '');
    x.set(`E${n}`, row?.spec);
    x.set(`H${n}`, row && row.min !== null ? `MIN ${row.min} | MAX ${s(row.max)}` : '');
    x.reading(`K${n}`, row?.readings[0]);
    // Column P is part of the merged heading in the form, so the later readings start one column on.
    for (let k = 0; k < 10; k++) x.reading(`${letter('L', k < 4 ? k : k + 1)}${n}`, row?.readings[k + 1]);
    x.reading(`W${n}`, row?.readings[11]);
  }
  const used = r.rows.filter((row) => row.instrument).map((row) => `${row.parameter}: ${row.instrument}`);
  x.set('B19', `Note: ${s(r.remarks)}${used.length ? ` | Instruments: ${used.join('; ')}` : ''}`);
  x.set('R19', `Inspected By: ${s(r.inspectedBy)}`);
}

function pipe(x: Sheet, r: Inspection) {
  const d = r.details;
  x.set('A3', `Machine No.:- ${s(r.machine)}`);
  x.set('D3', `Part Name:- ${r.partName}`);
  x.set('I3', `Date :- ${formatDay(r.date)}`);
  x.set('A4', `Customer :- ${s(d.customer || r.customerName)}`);
  x.set('D4', `Part No. :- ${r.partNo}`);
  x.set('I4', `Shift :- ${s(r.shift)}`);
  const lines = [7, 8, 9, 11, 13, 14, 15, 17, 18, 19, 20];
  // Checks left blank are not stored, so each one is put back on its own printed line.
  PIPE_CHECKS.forEach(([, name], i) => {
    const row = r.rows.find((q) => q.parameter === name);
    if (row) {
      x.set(`C${lines[i]}`, row.spec);
      x.set(`D${lines[i]}`, row.instrument);
    }
    ['F', 'G', 'H', 'I', 'J'].forEach((col, k) => x.reading(`${col}${lines[i]}`, row?.readings[k]));
    x.set(`K${lines[i]}`, row?.result);
  });
  for (const [n, key] of [
    [10, 'bend'],
    [12, 'weld'],
    [16, 'final'],
  ] as const) {
    x.set(`A${n}`, `Machine No.:- ${s(d[`${key}Machine`])}`);
    x.set(`E${n}`, `Operator Name :- ${s(d[`${key}Operator`])}`);
    x.set(`I${n}`, `Date :- ${d[`${key}Date`] ? formatDay(d[`${key}Date`]) : ''}`);
  }
  x.set('A21', `Inspector Sign :- ${s(r.inspectedBy)}`);
  x.set('D21', `Production Supervisor :- ${s(d.supervisor)}`);
  x.set('H21', `Quality Engineer :- ${s(r.approvedBy)}`);
}

function finalqc(x: Sheet, r: Inspection) {
  const d = r.details;
  const po = r.poNo ? `${r.poNo} / ${formatDay(r.poDate)}` : s(d.po);
  const head: Array<[string, string, string]> = [
    ['A3', 'Item Name', r.partName],
    ['D3', 'Item No.', r.partNo],
    ['G3', 'PO No. & Date', po],
    ['A4', 'Customer Name', s(d.customer || r.customerName)],
    ['D4', 'Invoice Date', d.invoiceDate ? formatDay(d.invoiceDate) : ''],
    ['G4', 'Heat No.', s(r.heatNo)],
    ['A5', 'Customer Drawing No.', s(d.drawingNo || r.drawingNo)],
    ['D5', 'Lot / Invoice Qty.', s(r.lotQty)],
    ['G5', 'Material Grade', gradeOf(r)],
  ];
  for (const [ref, label, value] of head) x.set(ref, `${label} :- ${value}`);
  for (let i = 0; i < 14; i++) {
    const row = r.rows[i];
    const n = 8 + i;
    x.set(`A${n}`, String(i + 1).padStart(2, '0'));
    x.set(`B${n}`, row?.parameter);
    x.set(`C${n}`, row ? `${s(row.spec)}${row.min !== null ? ` (MIN ${row.min} / MAX ${s(row.max)})` : ''}` : '');
    for (let k = 0; k < 5; k++) x.reading(`${letter('D', k)}${n}`, row?.readings[k]);
    x.set(`I${n}`, row?.result);
  }
  const conclusion = { accepted: 'Lot Accepted', deviation: 'Accepted Under Deviation', rejected: 'Lot Rejected' };
  x.set('A22', `Conclusion : ${conclusion[r.status]}`);
  x.set('F22', `Customer Approval (If required) : ${s(d.customerApproval)}`);
  x.set('A23', `Remarks (If any) : ${s(r.remarks)}`);
  x.set('A25', `Checked By : ${s(r.inspectedBy)}`);
  x.set('F25', `Reviewed By : ${s(r.approvedBy)}`);
}

const FILL = { receiving, cutting, setup, pipe, finalqc };
export const exportInspection = (r: Inspection) =>
  exportTemplate(r.kind, `${INSPECTIONS[r.kind].short} ${r.reportNo} ${r.partNo}.xlsx`, (x) => FILL[r.kind](x, r));

/** The template holds 246 challans; the list is limited to one month before this is called. */
export const JOBWORK_ROWS = 246;
export const exportJobwork = (rows: Jobwork[], label: string) =>
  exportTemplate(
    'jobwork',
    `Jobwork ${label}.xlsx`,
    (x) =>
      rows.forEach((w, i) => {
        const last = w.receipts.at(-1);
        const values = [
          i + 1,
          excelDate(w.outDate),
          w.challanNo,
          w.processorName,
          w.partName,
          w.partNo,
          w.process,
          w.outPcs,
          w.outKgs,
          w.packing,
          w.attachments.map((a) => a.name).join(', '),
          excelDate(last?.date),
          w.receipts.flatMap((r) => r.challanNo ?? []).join(', '),
          w.receipts.length ? w.inPcs : '',
          w.inKgs || '',
          w.outPcs - w.inPcs,
          w.outKgs === null ? '' : Number((w.outKgs - w.inKgs).toFixed(3)),
          w.receipts.flatMap((r) => r.attachments.map((a) => a.name)).join(', '),
          w.invoiceReceived ? 'YES' : 'NO',
          last?.checkedBy ?? w.checkedBy,
          w.enteredBy,
        ];
        values.forEach((v, k) => x.set(`${letter('A', k)}${i + 2}`, v));
      }),
    label,
  );

/**
 * Monthly attendance workbook. Employees keep the line they have in it. New people take the line of someone
 * who left; anyone still without a line is returned, so the user can be told.
 */
export async function exportAttendance(month: string, employees: RosterEmployee[], rows: AttendanceRow[]) {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const dayOf = (n: number) => `${month}-${String(n).padStart(2, '0')}`;
  const label = (part: 'long' | 'short') =>
    new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-US', { month: part, timeZone: 'UTC' });
  const marked = new Map(rows.map((r) => [`${r.employeeId}|${r.date}`, r]));
  const worked = (e: RosterEmployee) => e.isActive || rows.some((r) => r.employeeId === e.id);
  const waiting = employees.filter((e) => !e.templateRow && worked(e));
  const listed = employees
    .filter((e) => e.templateRow)
    .sort((a, b) => a.templateRow! - b.templateRow!)
    .map((e) => ({ row: e.templateRow!, person: worked(e) ? e : (waiting.shift() ?? null) }));
  await exportTemplate(
    'attendance',
    `Attendance ${month}.xlsx`,
    (x) => {
      x.set('C2', label('long').toUpperCase());
      x.set('C3', year);
      x.set('B5', excelDate(dayOf(1)));
      x.set('D5', excelDate(dayOf(days)));
      for (let n = 1; n <= 31; n++) {
        const col = columnName(4 + n);
        const date = new Date(Date.UTC(year, m - 1, n));
        x.set(`${col}8`, n <= days ? date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) : '');
        x.set(`${col}9`, n <= days ? excelDate(dayOf(n)) : '');
      }
      listed.forEach(({ row: top, person }, i) => {
        const bottom = (listed[i + 1]?.row ?? top + 7) - 1;
        // Blocks of seven lines keep both overtimes apart; shorter blocks have one line for the sum.
        const long = bottom - top >= 6;
        const tiffinRow = top + (long ? 6 : 4);
        x.set(`B${top}`, person?.name);
        for (let n = 1; n <= 31; n++) {
          const col = columnName(4 + n);
          const r = n <= days ? marked.get(`${person?.id}|${dayOf(n)}`) : undefined;
          for (let line = top + 1; line <= bottom; line++) x.set(`${col}${line}`, '');
          x.set(`${col}${top}`, r?.status);
          x.set(`${col}${top + 2}`, long ? r?.ot1 : (r?.ot1 ?? 0) + (r?.ot2 ?? 0) || '');
          if (long) x.set(`${col}${top + 4}`, r?.ot2);
          x.set(`${col}${tiffinRow}`, r?.tiffin ? 'T' : '');
        }
        const mine = rows.filter((r) => r.employeeId === person?.id);
        const count = (code: string) => mine.filter((r) => r.status === code).length;
        const range = `E${top}:AI${top}`;
        const present = count('P') + count('HD') / 2;
        x.formula(`AK${top}`, `COUNTIF(${range},"P")+0.5*COUNTIF(${range},"HD")`, present);
        x.formula(`AL${top}`, `COUNTIF(${range},"A")+0.5*COUNTIF(${range},"HD")`, count('A') + count('HD') / 2);
        x.formula(`AM${top}`, `COUNTIF(${range},"L")`, count('L'));
        x.formula(`AN${top}`, `COUNTIF(E${tiffinRow}:AI${tiffinRow},"T")`, mine.filter((r) => r.tiffin).length);
      });
    },
    `${label('short')} ${year}`,
  );
  return waiting;
}
