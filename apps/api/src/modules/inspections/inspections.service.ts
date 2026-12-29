import type { Request } from 'express';
import { eq, sql } from 'drizzle-orm';
import {
  INSPECTIONS,
  MAX_ROWS,
  READING_COLUMNS,
  STAGE_LABELS,
  calibrationState,
  hasNg,
  instrumentUsable,
  rowResult,
  type Inspection,
  type InspectionInput,
  type InspectionListItem,
  type InspectionQuery,
  type InspectionRow,
} from '@abvigor/shared';
import type { Tx } from '../../database/db.js';
import { inspections } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import {
  fieldError,
  financialYear,
  matches,
  natural,
  nextNumber,
  refuseFutureDate,
  rowsOf,
  shopToday,
  sortOrder,
  type SortColumns,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta } from '../../utils/response.js';
import { lockJob } from '../jobs/jobs.service.js';
import { INSPECTION_COLUMNS, INSPECTION_FROM } from './inspections.query.js';

const INSPECTION_SORT: SortColumns = {
  report: natural(sql`i.report_no`),
  date: sql`i.date`,
  part: natural(sql`p.part_no`),
  source: natural(sql`coalesce(m.number || ' · ' || m.name, s.name)`),
  heat: natural(sql`i.heat_no`),
  qty: sql`i.lot_qty`,
  status: sql`i.status`,
};

export const inspectionsService = {
  async list(q: InspectionQuery) {
    const rows = await rowsOf<InspectionListItem & { total: number }>(
      sql`select ${INSPECTION_COLUMNS}, (count(*) over ())::int as total ${INSPECTION_FROM}
          where ${q.kind ? sql`i.kind = ${q.kind}` : sql`true`} and ${q.status ? sql`i.status = ${q.status}` : sql`true`}
            and ${matches(q.search, sql`i.report_no`, sql`j.job_no`, sql`p.part_no`, sql`p.name`, sql`i.heat_no`, sql`s.name`, sql`e.name`)}
          order by ${sortOrder(q, INSPECTION_SORT, sql`i.date desc, i.created_at desc`)} limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`,
    );
    const items = rows.map(({ total: _total, ...row }) => row);
    return { items, meta: paginationMeta(q.page, q.pageSize, rows[0]?.total ?? 0) };
  },

  /** Material lots that passed receiving, for choosing the lot of a job card. */
  lots: () =>
    rowsOf<InspectionListItem>(
      sql`select ${INSPECTION_COLUMNS} ${INSPECTION_FROM}
          where i.kind = 'receiving' and i.status <> 'rejected' order by i.date desc, i.created_at desc limit 300`,
    ),

  async get(id: string): Promise<Inspection> {
    const [row] = await rowsOf<Inspection>(
      sql`select ${INSPECTION_COLUMNS}, i.supplier_id as "supplierId", i.machine_id as "machineId",
            i.employee_id as "employeeId", i.rows, i.details, i.remarks, i.approved_by as "approvedBy",
            p.grade, p.drawing_no as "drawingNo", p.drawing_rev as "drawingRev", p.drawings, coalesce(c.name, pc.name) as "customerName", o.po_no as "poNo",
            o.po_date::text as "poDate"
          ${INSPECTION_FROM}
          left join parties pc on pc.id = p.customer_id
          left join buyer_order_lines l on l.id = j.order_line_id
          left join buyer_orders o on o.id = l.order_id
          left join parties c on c.id = o.customer_id
          where i.id = ${id}`,
    );
    if (!row) throw errors.notFound('Inspection report');
    return row;
  },

  async save(id: string | null, input: InspectionInput, req: Request): Promise<Inspection> {
    const savedId = await change(
      req,
      `inspection.${id ? 'updated' : 'created'}`,
      { inUse: 'A selected master record no longer exists' },
      async (tx) => {
        await refuseFutureDate(input.date, 'date', 'The inspection date', tx);
        const [old] = id ? await tx.select().from(inspections).where(eq(inspections.id, id)).for('update') : [];
        if (id && !old) throw errors.notFound('Inspection report');
        if (old && old.kind !== input.kind) throw errors.conflict('The type of a report cannot be changed');

        const rows = await checkedRows(input, old?.rows ?? [], tx);
        const values = {
          ...input,
          rows,
          acceptedQty: input.kind === 'finalqc' && input.status !== 'rejected' ? input.acceptedQty : null,
        };
        await checkJob(id, old ?? null, values, tx);
        if (old?.kind === 'receiving' && input.status === 'rejected') await refuseUsedLot(old.id, tx);

        const { prefix } = INSPECTIONS[input.kind];
        const [row] = id
          ? await tx
              .update(inspections)
              .set({ ...values, updatedAt: new Date() })
              .where(eq(inspections.id, id))
              .returning()
          : await tx
              .insert(inspections)
              .values({
                ...values,
                reportNo: await nextNumber(tx, 'inspections', `${prefix}/${financialYear(input.date)}/`),
                createdBy: req.auth!.adminId,
              })
              .returning();
        return { id: row!.id, ref: row!.reportNo, result: row!.id };
      },
    );
    return this.get(savedId);
  },

  remove: (id: string, req: Request) =>
    change(
      req,
      'inspection.deleted',
      { inUse: 'Job cards were raised from this material lot, so the report cannot be deleted' },
      async (tx) => {
        const [old] = await tx.select().from(inspections).where(eq(inspections.id, id)).for('update');
        if (!old) throw errors.notFound('Inspection report');
        await checkJob(id, old, null, tx);
        await tx.delete(inspections).where(eq(inspections.id, id));
        return { id, ref: old.reportNo, result: { deleted: true } };
      },
    ),
};

/** Drops blank rows, settles each result and refuses a clean acceptance over a failed check. */
async function checkedRows(input: InspectionInput, before: InspectionRow[], tx: Tx): Promise<InspectionRow[]> {
  const columns = READING_COLUMNS[input.kind].length;
  const rows = input.rows
    .filter((r) => r.parameter && (input.kind !== 'pipe' || r.readings.some((x) => x.trim()) || r.result))
    .map((r) => ({ ...r, readings: Array.from({ length: columns }, (_, i) => r.readings[i]?.trim() ?? '') }))
    .map((r) => ({
      ...r,
      // A time without its reading means nothing, and only the setup report shows times.
      times: input.kind === 'setup' ? r.readings.map((v, i) => (v ? (r.times[i] ?? '') : '')) : [],
    }))
    .map((r) => ({ ...r, result: rowResult(r) }));
  if (!rows.some((r) => r.result || r.readings.some(Boolean))) throw fieldError('rows', 'Enter at least one reading');
  if (rows.length > MAX_ROWS[input.kind])
    throw fieldError('rows', `This report holds ${MAX_ROWS[input.kind]} parameters`);
  if (input.status === 'accepted' && hasNg(rows)) {
    const failed = rows.filter((r) => r.result === 'NG').map((r) => r.parameter);
    throw fieldError('status', `${failed.join(', ')} failed. Choose Rejected or Under deviation.`);
  }
  const ids = [...new Set(rows.flatMap((r) => (r.instrumentId ? [r.instrumentId] : [])))];
  if (!ids.length) return rows;
  {
    // Judged against the inspection date, so an old report can still be corrected after a gauge has expired.
    const found = await rowsOf<{
      id: string;
      code: string;
      status: string;
      type: string;
      serialNo: string | null;
      nextDue: string | null;
    }>(
      sql`select id, code, status, type, serial_no as "serialNo", next_due::text as "nextDue" from instruments
          where id in (${sql.join(
            ids.map((x) => sql`${x}::uuid`),
            sql`, `,
          )})`,
      tx,
    );
    const today = await shopToday(tx);
    const bad = found.find(
      (i) => !instrumentUsable({ ...i, status: input.date < today ? 'active' : i.status }, input.date),
    );
    if (bad)
      throw fieldError('rows', `Instrument ${bad.code} is not in valid calibration or not active. Choose another one.`);
    // What the instrument's calibration was is kept on the report; correcting a report does not rewrite it.
    return rows.map((r) => {
      const kept = before.find((b) => b.gauge && b.instrumentId === r.instrumentId)?.gauge;
      const now = found.find((i) => i.id === r.instrumentId);
      const gauge = now && {
        serialNo: now.serialNo,
        nextDue: now.nextDue,
        calibration: calibrationState(now.nextDue, input.date),
      };
      return { ...r, gauge: kept ?? gauge ?? null };
    });
  }
}

type Linked = { jobId: string | null; partId: string; kind: string; status: string; acceptedQty: number | null };

/** Keeps a job card's figures true: right part, open job, and never less passed than was dispatched. */
async function checkJob(id: string | null, before: Linked | null, after: Linked | null, tx: Tx) {
  const passed = (r: Linked | null) => (r?.kind === 'finalqc' && r.status !== 'rejected' ? (r.acceptedQty ?? 0) : 0);
  // Sorted, so two people moving reports between the same two jobs cannot lock each other out.
  const ids = [...new Set([before?.jobId, after?.jobId].filter((x) => x !== null && x !== undefined))].sort();
  for (const jobId of ids) {
    const job = await lockJob(jobId, tx);
    if (after?.jobId === jobId) {
      if (job.partId !== after.partId) throw fieldError('partId', `Job card ${job.jobNo} is for part ${job.partNo}`);
      if (before?.jobId !== jobId && job.status !== 'open')
        throw fieldError('jobId', `Job card ${job.jobNo} is ${job.status}`);
      if (!job.stages.some((s) => s.stage === after.kind))
        throw fieldError(
          'jobId',
          `${STAGE_LABELS[after.kind as keyof typeof STAGE_LABELS]} is not on the route of ${job.jobNo}`,
        );
    }
    const accepted =
      job.accepted - (before?.jobId === jobId ? passed(before) : 0) + (after?.jobId === jobId ? passed(after) : 0);
    if (accepted > job.qty && passed(after) && after?.jobId === jobId)
      throw fieldError('acceptedQty', `Job card ${job.jobNo} is for ${job.qty} pieces; this would pass ${accepted}`);
    if (accepted < job.dispatched)
      throw errors.conflict(
        `${job.dispatched} pieces of ${job.jobNo} were already dispatched, so ${id ? 'at least that many must stay passed' : 'this cannot be saved'}`,
      );
  }
}

async function refuseUsedLot(id: string, tx: Tx) {
  const used = await rowsOf<{ jobNo: string }>(
    sql`select job_no as "jobNo" from jobs where receipt_id = ${id} and cancelled_at is null and closed_at is null`,
    tx,
  );
  if (used.length)
    throw fieldError('status', `Job card ${used.map((j) => j.jobNo).join(', ')} uses this lot. Change its lot first.`);
}
