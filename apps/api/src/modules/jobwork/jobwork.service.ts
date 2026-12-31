import type { Request } from 'express';
import { and, eq, sql } from 'drizzle-orm';
import {
  jobworkLeft,
  type Jobwork,
  type JobworkInput,
  type JobworkInvoiceInput,
  type JobworkQuery,
  type JobworkReceiptInput,
  type JobworkSummary,
  type JobworkTotals,
} from '@abvigor/shared';
import type { Tx } from '../../database/db.js';
import { jobwork, jobworkReceipts, parties, parts } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import { fieldError, matches, nextNumber, refuseFutureDate, rowsOf, sortOrder } from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta } from '../../utils/response.js';
import { lockJob, requireOpenJob } from '../jobs/jobs.service.js';
import { JOBWORK_SORT, NEWEST_CHALLAN, OUTSIDE, jobworkList } from './jobwork.query.js';

async function lock(id: string, tx: Tx) {
  const [row] = await tx.select().from(jobwork).where(eq(jobwork.id, id)).for('update');
  if (!row) throw errors.notFound('Jobwork challan');
  const [sum] = await rowsOf<{ pcs: number; kgs: number; first: string | null; uncounted: boolean }>(
    sql`select coalesce(sum(pcs), 0)::int as pcs, coalesce(sum(kgs), 0)::float8 as kgs, min(date)::text as first,
          coalesce(bool_or(pcs = 0), false) as uncounted
        from jobwork_receipts where jobwork_id = ${id}`,
    tx,
  );
  return { ...row, inPcs: sum!.pcs, inKgs: sum!.kgs, firstReceipt: sum!.first, uncounted: sum!.uncounted };
}

export const jobworkService = {
  async list(q: JobworkQuery) {
    const state = {
      pending: OUTSIDE,
      completed: sql`not ${OUTSIDE}`,
      invoice_pending: sql`not ${OUTSIDE} and not w.invoice_received`,
    };
    const rows = await jobworkList(
      sql`${q.state ? state[q.state] : sql`true`}
          and ${q.processorId ? sql`w.processor_id = ${q.processorId}` : sql`true`}
          and ${q.month ? sql`to_char(w.out_date, 'YYYY-MM') = ${q.month}` : sql`true`}
          and ${matches(q.search, sql`w.challan_no`, sql`v.name`, sql`p.part_no`, sql`p.name`, sql`w.process`, sql`j.job_no`, sql`w.invoice_no`)}`,
      sql`limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`,
      sortOrder(q, JOBWORK_SORT, NEWEST_CHALLAN),
    );
    const items = rows.map(({ total: _total, ...row }): Jobwork => row);
    return { items, meta: paginationMeta(q.page, q.pageSize, rows[0]?.total ?? 0) };
  },

  async get(id: string): Promise<Jobwork> {
    const [row] = await jobworkList(sql`w.id = ${id}`);
    if (!row) throw errors.notFound('Jobwork challan');
    const { total: _total, ...item } = row;
    return item;
  },

  async summary(processorId?: string): Promise<JobworkSummary> {
    const whose = processorId ? sql`w.processor_id = ${processorId}` : sql`true`;
    const days = await rowsOf<{ date: string } & JobworkTotals>(
      sql`select date::text as date, sum(challans)::int as challans, sum("outPcs")::int as "outPcs",
            sum("outKgs")::float8 as "outKgs", sum("inPcs")::int as "inPcs", sum("inKgs")::float8 as "inKgs"
          from (
            select w.out_date as date, 1 as challans, w.out_pcs as "outPcs", coalesce(w.out_kgs, 0) as "outKgs",
              0 as "inPcs", 0 as "inKgs" from jobwork w where ${whose}
            union all
            select r.date, 0, 0, 0, r.pcs, coalesce(r.kgs, 0)
              from jobwork_receipts r join jobwork w on w.id = r.jobwork_id where ${whose}
          ) x group by date order by x.date desc`,
    );
    const total = (key: keyof JobworkTotals) => Number(days.reduce((n, d) => n + d[key], 0).toFixed(3));
    return {
      challans: total('challans'),
      outPcs: total('outPcs'),
      outKgs: total('outKgs'),
      inPcs: total('inPcs'),
      inKgs: total('inKgs'),
      days,
    };
  },

  async save(id: string | null, body: JobworkInput, req: Request): Promise<Jobwork> {
    const { receiptId, inDate, inChallanNo, inPcs, inKgs, challanNo, ...input } = body;
    const savedId = await change(
      req,
      `jobwork.${id ? 'updated' : 'created'}`,
      { duplicate: 'That outward challan number already exists' },
      async (tx) => {
        await refuseFutureDate(input.outDate, 'outDate', 'The outward date', tx);
        const old = id ? await lock(id, tx) : null;
        if (inDate) await refuseFutureDate(inDate, 'inDate', 'The inward date', tx);
        if (!old || old.jobId !== input.jobId || old.partId !== input.partId)
          await requireOpenJob(input.jobId, input.partId, tx);
        if (input.jobId) {
          const job = await lockJob(input.jobId, tx);
          if (!job.stages.some((s) => s.stage === 'jobwork'))
            throw fieldError('jobId', `Jobwork is not on the route of ${job.jobNo}. Add it on the job card first.`);
          if (input.outPcs > job.qty) throw fieldError('outPcs', `Job card ${job.jobNo} is for ${job.qty} pieces`);
        }
        const [party] = await tx.select().from(parties).where(eq(parties.id, input.processorId));
        if (party?.kind !== 'processor') throw fieldError('processorId', 'Select a processor');
        const [part] = await tx.select({ grams: parts.weightGrams }).from(parts).where(eq(parts.id, input.partId));
        if (!part) throw fieldError('partId', 'Part not found');
        const weightGrams = old?.partId === input.partId ? old.weightGrams : part.grams;
        const values = {
          ...input,
          weightGrams,
          challanNo:
            challanNo ?? old?.challanNo ?? (await nextNumber(tx, 'jobwork', `ABV-JW-${input.outDate.slice(0, 4)}-`, 6)),
        };
        const [row] = id
          ? await tx
              .update(jobwork)
              .set({ ...values, updatedAt: new Date() })
              .where(eq(jobwork.id, id))
              .returning()
          : await tx
              .insert(jobwork)
              .values({ ...values, createdBy: req.auth!.adminId })
              .returning();
        if (inDate) {
          const inward = { date: inDate, challanNo: inChallanNo, pcs: inPcs ?? 0, kgs: inKgs };
          if (receiptId) {
            const changed = await tx
              .update(jobworkReceipts)
              .set(inward)
              .where(and(eq(jobworkReceipts.id, receiptId), eq(jobworkReceipts.jobworkId, row!.id)))
              .returning({ id: jobworkReceipts.id });
            if (!changed.length) throw errors.notFound('Inward entry');
          } else {
            await tx.insert(jobworkReceipts).values({ ...inward, jobworkId: row!.id, createdBy: req.auth!.adminId });
          }
        }
        // Checked once everything is written, so the outward and inward halves are judged together.
        const now = await lock(row!.id, tx);
        if (now.inPcs > now.outPcs)
          throw inPcs
            ? fieldError('inPcs', `Only ${now.outPcs - (now.inPcs - inPcs)} pieces are still outside`)
            : fieldError('outPcs', `${now.inPcs} pieces already came back`);
        if (now.outPcs && now.uncounted)
          throw fieldError('outPcs', 'Goods on this challan already came back by weight, without pieces');
        const { left } = jobworkLeft(now);
        if (!now.outPcs && left < 0)
          throw inKgs
            ? fieldError('inKgs', `Only ${Number((left + inKgs).toFixed(3))} kg are still outside`)
            : fieldError('outKgs', `${now.inKgs} kg already came back`);
        if (now.firstReceipt && now.outDate > now.firstReceipt)
          throw inDate && inDate < now.outDate
            ? fieldError('inDate', 'Goods cannot come back before they went out')
            : fieldError('outDate', 'Goods came back before this date');
        return { id: row!.id, ref: row!.challanNo, result: row!.id };
      },
    );
    return this.get(savedId);
  },

  async receive(id: string, input: JobworkReceiptInput, req: Request): Promise<Jobwork> {
    await change(req, 'jobwork.received', {}, async (tx) => {
      const row = await lock(id, tx);
      await refuseFutureDate(input.date, 'date', 'The inward date', tx);
      if (input.date < row.outDate) throw fieldError('date', 'Goods cannot come back before they went out');
      const { left, unit } = jobworkLeft(row);
      if (unit === 'pcs') {
        if (!input.pcs) throw fieldError('pcs', 'Enter the pieces');
        if (input.pcs > left) throw fieldError('pcs', `Only ${left} pieces are still outside`);
      } else {
        if (input.pcs) throw fieldError('pcs', 'These goods went out by weight only');
        if (!input.kgs) throw fieldError('kgs', 'Enter the weight');
        if (input.kgs > left) throw fieldError('kgs', `Only ${left} kg are still outside`);
      }
      await tx.insert(jobworkReceipts).values({ ...input, jobworkId: id, createdBy: req.auth!.adminId });
      return { id, ref: row.challanNo, result: null };
    });
    return this.get(id);
  },

  async setInvoice(id: string, invoice: JobworkInvoiceInput, req: Request): Promise<Jobwork> {
    await change(req, 'jobwork.invoiced', {}, async (tx) => {
      const row = await lock(id, tx);
      await tx
        .update(jobwork)
        .set({ ...invoice, updatedAt: new Date() })
        .where(eq(jobwork.id, id));
      return { id, ref: row.challanNo, result: null };
    });
    return this.get(id);
  },

  async removeReceipt(id: string, receiptId: string, req: Request): Promise<Jobwork> {
    await change(req, 'jobwork.receipt_deleted', {}, async (tx) => {
      const row = await lock(id, tx);
      const gone = await tx
        .delete(jobworkReceipts)
        .where(sql`${jobworkReceipts.id} = ${receiptId} and ${jobworkReceipts.jobworkId} = ${id}`)
        .returning({ id: jobworkReceipts.id });
      if (!gone.length) throw errors.notFound('Inward entry');
      return { id, ref: row.challanNo, result: null };
    });
    return this.get(id);
  },

  remove: (id: string, req: Request) =>
    change(req, 'jobwork.deleted', {}, async (tx) => {
      const row = await lock(id, tx);
      if (row.firstReceipt) throw errors.conflict('Goods came back on this challan. Remove the inward entries first.');
      await tx.delete(jobwork).where(eq(jobwork.id, id));
      return { id, ref: row.challanNo, result: { deleted: true } };
    }),
};
