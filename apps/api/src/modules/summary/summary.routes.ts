import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { HIDDEN_MODULES, STAGES, STAGE_LABELS, type ErpSummary } from '@abvigor/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { actorHas, requirePermission } from '../../middleware/authorize.js';
import { stillOutside } from '../jobwork/jobwork.query.js';
import { asyncRoute } from '../../utils/async.js';
import { SHOP_TODAY, rowsOf } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { listJobs } from '../jobs/jobs.service.js';

export const summaryRouter = Router();
summaryRouter.use(asyncRoute(authenticate));

/** For the sums of each challan, named `w` in the queries below. */
const HELD = stillOutside(sql`w.out_pcs`, sql`w.out_kgs`, sql`w.pcs`, sql`w.kgs`);

interface Counts {
  openOrders: number;
  jobworkPcs: number;
  jobworkKgs: number;
  invoicesPending: number;
  inspectionsToday: number;
  passRate: number | null;
  accepted: number;
  deviation: number;
  rejected30: number;
}

/**
 * @openapi
 * /summary:
 *   get:
 *     tags: [Dashboard]
 *     summary: Production figures and the things that need attention, limited to what the user may view
 *     responses:
 *       200: { description: Summary }
 */
summaryRouter.get(
  '/',
  requirePermission('dashboard.view'),
  asyncRoute(async (req, res) => {
    const may = (module: string) => !HIDDEN_MODULES.includes(module) && actorHas(req, `${module}.view`);
    const [[counts], jobs, jobworkLate, gauges, rejected, processors] = await Promise.all([
      rowsOf<Counts>(sql`
        with w as (
          select x.out_pcs, x.out_kgs, x.invoice_received, coalesce(sum(r.pcs), 0) as pcs, coalesce(sum(r.kgs), 0) as kgs
          from jobwork x left join jobwork_receipts r on r.jobwork_id = x.id group by x.id
        ), i as (select status, date from inspections where date > ${SHOP_TODAY} - 30)
        select
          (select count(*) from buyer_orders o where o.cancelled_at is null and exists (
            select 1 from buyer_order_lines l where l.order_id = o.id and l.invoiced_qty < l.qty and l.pcs > (
              select coalesce(sum(d.qty), 0) from dispatches d join jobs j on j.id = d.job_id
              where j.order_line_id = l.id)))::int as "openOrders",
          (select coalesce(sum(out_pcs - pcs), 0) from w where ${HELD})::int as "jobworkPcs",
          (select coalesce(sum(greatest(coalesce(out_kgs, 0) - kgs, 0)), 0) from w where ${HELD})::float8 as "jobworkKgs",
          (select count(*) from w where not ${HELD} and not invoice_received)::int as "invoicesPending",
          (select count(*) from i where date = ${SHOP_TODAY})::int as "inspectionsToday",
          (select round(100.0 * count(*) filter (where status <> 'rejected') / nullif(count(*), 0)) from i)::int as "passRate",
          (select count(*) from i where status = 'accepted')::int as accepted,
          (select count(*) from i where status = 'deviation')::int as deviation,
          (select count(*) from i where status = 'rejected')::int as "rejected30"`),
      listJobs(sql`j.cancelled_at is null and j.closed_at is null`),
      rowsOf<{ challanNo: string; name: string; pcs: number; kgs: number }>(sql`
        select w.challan_no as "challanNo", p.name, (w.out_pcs - coalesce(sum(r.pcs), 0))::int as pcs,
          (coalesce(w.out_kgs, 0) - coalesce(sum(r.kgs), 0))::float8 as kgs
        from jobwork w join parties p on p.id = w.processor_id left join jobwork_receipts r on r.jobwork_id = w.id
        where w.due_date < ${SHOP_TODAY} group by w.id, p.name
        having ${stillOutside(sql`w.out_pcs`, sql`w.out_kgs`, sql`sum(r.pcs)`, sql`sum(r.kgs)`)} order by w.due_date limit 5`),
      rowsOf<{ code: string; name: string; due: string; overdue: boolean }>(sql`
        select code, name, to_char(next_due, 'DD Mon YYYY') as due, next_due < ${SHOP_TODAY} as overdue
        from instruments where status = 'active' and next_due <= ${SHOP_TODAY} + 30 order by next_due limit 5`),
      rowsOf<{ id: string; kind: string; reportNo: string; partNo: string }>(sql`
        select i.id, i.kind, i.report_no as "reportNo", p.part_no as "partNo"
        from inspections i join parts p on p.id = i.part_id
        where i.status = 'rejected' and i.date > ${SHOP_TODAY} - 7 order by i.date desc limit 5`),
      rowsOf<ErpSummary['processors'][number]>(sql`
        select p.id, p.name, sum(w.out_pcs - w.pcs)::int as pcs,
          sum(greatest(coalesce(w.out_kgs, 0) - w.kgs, 0))::float8 as kgs
        from (
          select x.processor_id, x.out_pcs, x.out_kgs, coalesce(sum(r.pcs), 0) as pcs, coalesce(sum(r.kgs), 0) as kgs
          from jobwork x left join jobwork_receipts r on r.jobwork_id = x.id group by x.id
        ) w join parties p on p.id = w.processor_id
        where ${HELD} group by p.id order by pcs desc, kgs desc limit 6`),
    ]);
    const open = jobs.filter((j) => j.status === 'open');
    const late = open.filter((j) => j.late);
    const c = counts!;
    const data: ErpSummary = {
      openOrders: may('orders') ? c.openOrders : 0,
      openJobs: may('jobs') ? open.length : 0,
      lateJobs: may('jobs') ? late.length : 0,
      readyToDispatch: may('dispatch') ? open.reduce((n, j) => n + Math.max(j.accepted - j.dispatched, 0), 0) : 0,
      jobworkPcs: may('jobwork') ? c.jobworkPcs : 0,
      jobworkKgs: may('jobwork') ? c.jobworkKgs : 0,
      invoicesPending: may('jobwork') ? c.invoicesPending : 0,
      inspectionsToday: may('quality') ? c.inspectionsToday : 0,
      passRate: may('quality') ? c.passRate : null,
      rejected30: may('quality') ? c.rejected30 : 0,
      processors: may('jobwork') ? processors : [],
      quality: may('quality')
        ? { accepted: c.accepted, deviation: c.deviation, rejected: c.rejected30 }
        : { accepted: 0, deviation: 0, rejected: 0 },
      byStage: may('jobs')
        ? STAGES.map((stage) => ({ stage, count: open.filter((j) => j.current === stage).length }))
        : [],
      alerts: [
        ...(may('jobs')
          ? late.slice(0, 5).map((j) => ({
              kind: 'late' as const,
              title: `${j.jobNo} is late`,
              detail: `${j.partNo} · waiting at ${j.current ? STAGE_LABELS[j.current] : 'the end'}`,
              to: `/jobs/${j.id}`,
            }))
          : []),
        ...(may('quality')
          ? rejected.map((r) => ({
              kind: 'rejected' as const,
              title: `${r.reportNo} rejected`,
              detail: r.partNo,
              to: `/quality/${r.kind}/${r.id}`,
            }))
          : []),
        ...(may('jobwork')
          ? jobworkLate.map((w) => ({
              kind: 'jobwork' as const,
              title: `Challan ${w.challanNo} is overdue`,
              detail: `${w.pcs ? `${w.pcs} pcs` : `${w.kgs} kg`} with ${w.name}`,
              to: `/jobwork?search=${encodeURIComponent(w.challanNo)}`,
            }))
          : []),
        ...(may('masters')
          ? gauges.map((g) => ({
              kind: 'calibration' as const,
              title: `${g.code} calibration ${g.overdue ? 'overdue' : 'due soon'}`,
              detail: `${g.name} · ${g.due}`,
              to: `/masters/instruments?search=${encodeURIComponent(g.code)}`,
            }))
          : []),
      ],
    };
    sendOk(res, data);
  }),
);
