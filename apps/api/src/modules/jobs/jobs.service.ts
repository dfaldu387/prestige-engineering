import type { Request } from 'express';
import { eq, sql, type SQL } from 'drizzle-orm';
import {
  STAGE_LABELS,
  compareValues,
  type Dispatch,
  type InspectionKind,
  type InspectionStatus,
  type Job,
  type JobInput,
  type JobListItem,
  type JobQuery,
  type JobStage,
  type Stage,
} from '@abvigor/shared';
import { db, type Tx } from '../../database/db.js';
import { jobs } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import {
  SHOP_TODAY,
  fieldError,
  financialYear,
  matches,
  nextNumber,
  rowsOf,
  type Executor,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta } from '../../utils/response.js';
import { inspectionList } from '../inspections/inspections.query.js';
import { jobworkList } from '../jobwork/jobwork.query.js';
import { dispatchList } from '../dispatches/dispatches.query.js';

interface JobRow extends Omit<JobListItem, 'stages' | 'current' | 'status'> {
  orderLineId: string | null;
  receiptId: string | null;
  receiptNo: string | null;
  receiptStatus: InspectionStatus | null;
  heatNo: string | null;
  route: Stage[];
  remarks: string | null;
  closed: boolean;
  cancelled: boolean;
  /** Latest result of each kind of report. */
  latest: Partial<Record<InspectionKind, InspectionStatus>>;
  challans: number;
  outPcs: number;
  inPcs: number;
}

const nos = (n: number) => n.toLocaleString('en-IN');

/** Where each stage of a job stands, worked out from the records linked to it. */
export function stagesOf(j: JobRow): JobStage[] {
  const inspected = (kind: InspectionKind): JobStage => {
    const status = j.latest[kind] ?? (kind === 'receiving' ? j.receiptStatus : null);
    if (!status) return { stage: kind, state: 'pending', note: null };
    if (status === 'rejected') return { stage: kind, state: 'rejected', note: 'Rejected' };
    return { stage: kind, state: 'done', note: status === 'deviation' ? 'Under deviation' : null };
  };
  return j.route.map((stage): JobStage => {
    if (stage === 'jobwork') {
      if (!j.challans) return { stage, state: 'pending', note: null };
      const back = j.inPcs >= j.outPcs;
      return { stage, state: back ? 'done' : 'active', note: `${nos(j.inPcs)} of ${nos(j.outPcs)} back` };
    }
    if (stage === 'finalqc') {
      const note = `${nos(j.accepted)} of ${nos(j.qty)} passed`;
      if (j.accepted >= j.qty) return { stage, state: 'done', note };
      if (j.accepted > 0) return { stage, state: 'active', note };
      return inspected(stage);
    }
    if (stage === 'dispatch') {
      const note = j.dispatched ? `${nos(j.dispatched)} of ${nos(j.qty)} sent` : null;
      return { stage, state: j.dispatched >= j.qty ? 'done' : j.dispatched ? 'active' : 'pending', note };
    }
    return inspected(stage);
  });
}

function toListItem(j: JobRow): JobListItem {
  const stages = stagesOf(j);
  const status = j.cancelled ? 'cancelled' : j.closed || j.dispatched >= j.qty ? 'completed' : 'open';
  return {
    id: j.id,
    jobNo: j.jobNo,
    status,
    partId: j.partId,
    partNo: j.partNo,
    partName: j.partName,
    customerName: j.customerName,
    orderId: j.orderId,
    poNo: j.poNo,
    qty: j.qty,
    startDate: j.startDate,
    dueDate: j.dueDate,
    late: status === 'open' && j.late,
    accepted: j.accepted,
    dispatched: j.dispatched,
    stages,
    current: status === 'open' ? (stages.find((s) => s.state !== 'done')?.stage ?? null) : null,
  };
}

function jobRows(where: SQL, executor: Executor = db): Promise<JobRow[]> {
  return rowsOf<JobRow>(
    sql`
    select j.id, j.job_no as "jobNo", j.part_id as "partId", p.part_no as "partNo", p.name as "partName",
      coalesce(c.name, pc.name) as "customerName", o.id as "orderId", o.po_no as "poNo", j.qty,
      j.start_date::text as "startDate", j.due_date::text as "dueDate",
      coalesce(j.due_date < ${SHOP_TODAY}, false) as late,
      j.order_line_id as "orderLineId", j.receipt_id as "receiptId", r.report_no as "receiptNo",
      r.status as "receiptStatus", j.heat_no as "heatNo", j.route, j.remarks,
      j.closed_at is not null as closed, j.cancelled_at is not null as cancelled,
      coalesce(i.latest, '{}'::jsonb) as latest, coalesce(i.accepted, 0)::int as accepted,
      coalesce(w.challans, 0)::int as challans, coalesce(w.out_pcs, 0)::int as "outPcs",
      coalesce(w.in_pcs, 0)::int as "inPcs", coalesce(d.qty, 0)::int as dispatched
    from jobs j
    join parts p on p.id = j.part_id
    left join parties pc on pc.id = p.customer_id
    left join buyer_order_lines l on l.id = j.order_line_id
    left join buyer_orders o on o.id = l.order_id
    left join parties c on c.id = o.customer_id
    left join inspections r on r.id = j.receipt_id
    left join lateral (
      select jsonb_object_agg(k.kind, k.status) as latest,
        (select sum(f.accepted_qty) from inspections f
          where f.job_id = j.id and f.kind = 'finalqc' and f.status <> 'rejected') as accepted
      from (select distinct on (kind) kind, status from inspections
            where job_id = j.id order by kind, date desc, created_at desc) k
    ) i on true
    left join lateral (
      select count(*) as challans, sum(x.out_pcs) as out_pcs, sum(least(coalesce(b.pcs, 0), x.out_pcs)) as in_pcs
      from jobwork x
      left join (select jobwork_id, sum(pcs) as pcs from jobwork_receipts group by 1) b on b.jobwork_id = x.id
      where x.job_id = j.id
    ) w on true
    left join lateral (select sum(qty) as qty from dispatches where job_id = j.id) d on true
    where ${where}
    order by j.cancelled_at is not null, j.due_date nulls last, j.created_at desc`,
    executor,
  );
}

export async function listJobs(where: SQL): Promise<JobListItem[]> {
  return (await jobRows(where)).map(toListItem);
}

/** Locks a job so that quantities checked against it cannot change before the write. */
export async function lockJob(
  id: string,
  tx: Tx,
  path = 'jobId',
): Promise<JobListItem & { orderLineId: string | null }> {
  const [locked] = await rowsOf<{ id: string }>(sql`select id from jobs where id = ${id} for update`, tx);
  if (!locked) throw fieldError(path, 'Job card not found');
  const [row] = await jobRows(sql`j.id = ${id}`, tx);
  return { ...toListItem(row!), orderLineId: row!.orderLineId };
}

/** For a record being linked to a job: the job must be open and for the same part. */
export async function requireOpenJob(jobId: string | null, partId: string, tx: Tx): Promise<void> {
  if (!jobId) return;
  const job = await lockJob(jobId, tx);
  if (job.status !== 'open') throw fieldError('jobId', `Job card ${job.jobNo} is ${job.status}`);
  if (job.partId !== partId) throw fieldError('partId', `Job card ${job.jobNo} is for part ${job.partNo}`);
}

/** Job cards get their stage and status after the query, so they are sorted here. */
const JOB_SORT: Record<string, (j: JobListItem) => string | number | null> = {
  job: (j) => j.jobNo,
  part: (j) => j.partNo,
  buyer: (j) => j.customerName,
  qty: (j) => j.qty,
  now: (j) => j.current ?? j.status,
  due: (j) => j.dueDate,
};

export const jobsService = {
  async list(q: JobQuery) {
    const all = await listJobs(
      sql`${q.orderId ? sql`o.id = ${q.orderId}` : sql`true`}
          and ${matches(q.search, sql`j.job_no`, sql`p.part_no`, sql`p.name`, sql`o.po_no`, sql`c.name`, sql`pc.name`, sql`j.heat_no`)}`,
    );
    const items = all.filter((j) => (!q.status || j.status === q.status) && (!q.stage || j.current === q.stage));
    const value = q.sortBy && Object.hasOwn(JOB_SORT, q.sortBy) ? JOB_SORT[q.sortBy] : undefined;
    if (value) items.sort((a, b) => compareValues(value(a), value(b), q.sortDir));
    const from = (q.page - 1) * q.pageSize;
    return { items: items.slice(from, from + q.pageSize), meta: paginationMeta(q.page, q.pageSize, items.length) };
  },

  async get(id: string): Promise<Job> {
    const [row] = await jobRows(sql`j.id = ${id}`);
    if (!row) throw errors.notFound('Job card');
    const [inspections, jobwork, dispatches] = await Promise.all([
      inspectionList(sql`i.job_id = ${id} or i.id = ${row.receiptId}`),
      jobworkList(sql`w.job_id = ${id}`),
      dispatchList(sql`d.job_id = ${id}`) as Promise<Dispatch[]>,
    ]);
    const { orderLineId, receiptId, receiptNo, heatNo, route, remarks } = row;
    return {
      ...toListItem(row),
      orderLineId,
      receiptId,
      receiptNo,
      heatNo,
      route,
      remarks,
      inspections,
      jobwork,
      dispatches,
    };
  },

  async save(id: string | null, input: JobInput, req: Request): Promise<Job> {
    const jobId = await change(
      req,
      `job.${id ? 'updated' : 'created'}`,
      { duplicate: 'That job card number already exists' },
      async (tx) => {
        const old = id ? await lockJob(id, tx) : null;
        if (old && old.status !== 'open') throw errors.conflict(`Job card ${old.jobNo} is ${old.status}`);
        await checkLinks(input, old?.orderLineId ?? null, tx);
        if (old) {
          if (old.partId !== input.partId || (old.orderLineId ?? null) !== input.orderLineId) {
            if (old.dispatched) throw fieldError('orderLineId', 'Goods were already dispatched on this job card');
          }
          if (old.partId !== input.partId) {
            const [used] = await rowsOf<{ n: number }>(
              sql`select ((select count(*) from inspections where job_id = ${id})
                        + (select count(*) from jobwork where job_id = ${id}))::int as n`,
              tx,
            );
            if (used!.n) throw fieldError('partId', 'The part cannot change once reports or jobwork are linked');
          }
          if (input.qty < old.dispatched)
            throw fieldError('qty', `${nos(old.dispatched)} pieces were already dispatched`);
        }
        const lot = input.receiptId ? await receivedLot(input.receiptId, tx) : null;
        const { jobNo, ...rest } = input;
        const values = { ...rest, heatNo: input.heatNo ?? lot?.heatNo ?? null };
        const [row] = id
          ? await tx
              .update(jobs)
              .set({ ...values, ...(jobNo ? { jobNo } : {}), updatedAt: new Date() })
              .where(eq(jobs.id, id))
              .returning()
          : await tx
              .insert(jobs)
              .values({
                ...values,
                jobNo: jobNo ?? (await nextNumber(tx, 'jobs', `JC/${financialYear(input.startDate)}/`)),
                createdBy: req.auth!.adminId,
              })
              .returning();
        return { id: row!.id, ref: row!.jobNo, result: row!.id };
      },
    );
    return this.get(jobId);
  },

  async act(id: string, action: 'cancel' | 'close' | 'reopen', req: Request): Promise<Job> {
    await change(
      req,
      `job.${action === 'cancel' ? 'cancelled' : action === 'close' ? 'closed' : 'reopened'}`,
      {},
      async (tx) => {
        const job = await lockJob(id, tx);
        if (action === 'reopen' ? job.status === 'open' : job.status !== 'open')
          throw errors.conflict(`Job card ${job.jobNo} is ${job.status}`);
        if (action === 'cancel' && job.dispatched)
          throw errors.conflict('Goods were dispatched on this job card. Close it instead of cancelling it.');
        const pending = job.stages.find((s) => s.stage === 'jobwork' && s.state === 'active');
        if (action !== 'reopen' && pending)
          throw errors.conflict(`${STAGE_LABELS.jobwork} is still outside (${pending.note}). Receive it first.`);
        await tx
          .update(jobs)
          .set({
            cancelledAt: action === 'cancel' ? new Date() : null,
            closedAt: action === 'close' ? new Date() : null,
            updatedAt: new Date(),
          })
          .where(eq(jobs.id, id));
        return { id, ref: job.jobNo, result: null };
      },
    );
    return this.get(id);
  },
};

async function receivedLot(id: string, tx: Tx) {
  const [lot] = await rowsOf<{ kind: string; status: InspectionStatus; heatNo: string | null; reportNo: string }>(
    sql`select kind, status, heat_no as "heatNo", report_no as "reportNo" from inspections where id = ${id}`,
    tx,
  );
  if (lot?.kind !== 'receiving') throw fieldError('receiptId', 'Material lot not found');
  if (lot.status === 'rejected') throw fieldError('receiptId', `Lot ${lot.reportNo} was rejected at receiving`);
  return lot;
}

async function checkLinks(input: JobInput, previousLine: string | null, tx: Tx) {
  const [part] = await rowsOf<{ active: boolean }>(
    sql`select is_active as active from parts where id = ${input.partId}`,
    tx,
  );
  if (!part) throw fieldError('partId', 'Part not found');
  if (!input.orderLineId) return;
  const [line] = await rowsOf<{ partId: string; cancelled: boolean }>(
    sql`select l.part_id as "partId", o.cancelled_at is not null as cancelled
        from buyer_order_lines l join buyer_orders o on o.id = l.order_id where l.id = ${input.orderLineId}
        for share of o`,
    tx,
  );
  if (!line) throw fieldError('orderLineId', 'Buyer order item not found');
  if (line.cancelled && previousLine !== input.orderLineId)
    throw fieldError('orderLineId', 'That buyer order is cancelled');
  if (line.partId !== input.partId) throw fieldError('partId', 'The buyer order item is for another part');
}
