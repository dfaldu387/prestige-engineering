import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import { dispatchEditSchema, dispatchSchema, erpListSchema } from '@abvigor/shared';
import { dispatches } from '../../database/schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { errors } from '../../utils/errors.js';
import { fieldError, matches, refuseFutureDate, rowsOf, uuidParam, sortOrder } from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta, sendOk } from '../../utils/response.js';
import { listJobs, lockJob } from '../jobs/jobs.service.js';
import { DISPATCH_SORT, NEWEST_DISPATCH, dispatchList } from './dispatches.query.js';

export const dispatchesRouter = Router();
dispatchesRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /dispatches:
 *   get:
 *     tags: [Dispatches]
 *     summary: Goods sent to buyers
 *     responses:
 *       200: { description: Paginated dispatches }
 *   post:
 *     tags: [Dispatches]
 *     summary: Record a dispatch against a job card. Limited to pieces passed by final inspection.
 *     responses:
 *       201: { description: Created }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
dispatchesRouter.get(
  '/',
  requirePermission('dispatch.view'),
  asyncRoute(async (req, res) => {
    const q = parse(erpListSchema, req.query);
    const rows = await dispatchList(
      matches(
        q.search,
        sql`d.invoice_no`,
        sql`j.job_no`,
        sql`p.part_no`,
        sql`p.name`,
        sql`o.po_no`,
        sql`c.name`,
        sql`pc.name`,
        sql`d.vehicle_no`,
      ),
      sql`limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`,
      sortOrder(q, DISPATCH_SORT, NEWEST_DISPATCH),
    );
    const items = rows.map(({ total: _total, ...row }) => row);
    sendOk(res, items, 200, paginationMeta(q.page, q.pageSize, rows[0]?.total ?? 0));
  }),
);

/** Job cards with pieces that passed final inspection and have not left yet. */
dispatchesRouter.get(
  '/ready',
  requirePermission('dispatch.view'),
  asyncRoute(async (_req, res) => {
    const open = await listJobs(sql`j.cancelled_at is null and j.closed_at is null`);
    sendOk(
      res,
      open.filter((j) => j.accepted > j.dispatched),
    );
  }),
);

dispatchesRouter.post(
  '/',
  requirePermission('dispatch.edit'),
  asyncRoute(async (req, res) => {
    const input = parse(dispatchSchema, req.body);
    const result = await change(req, 'dispatch.created', {}, async (tx) => {
      await refuseFutureDate(input.date, 'date', 'The dispatch date', tx);
      const job = await lockJob(input.jobId, tx);
      if (job.status !== 'open') throw fieldError('jobId', `Job card ${job.jobNo} is ${job.status}`);
      const ready = job.accepted - job.dispatched;
      if (input.qty > ready)
        throw fieldError(
          'qty',
          ready > 0
            ? `Only ${ready} pieces passed final inspection and are ready`
            : 'Nothing has passed final inspection yet',
        );
      if (job.orderLineId) {
        const [line] = await rowsOf<{ qty: number; cancelled: boolean }>(
          sql`select l.pcs as qty, o.cancelled_at is not null as cancelled
              from buyer_order_lines l join buyer_orders o on o.id = l.order_id
              where l.id = ${job.orderLineId} for update of l`,
          tx,
        );
        if (line!.cancelled) throw fieldError('jobId', 'The buyer order of this job card is cancelled');
        const [sent] = await rowsOf<{ qty: number }>(
          sql`select coalesce(sum(d.qty), 0)::int as qty from dispatches d join jobs j on j.id = d.job_id
              where j.order_line_id = ${job.orderLineId}`,
          tx,
        );
        const left = line!.qty - sent!.qty;
        if (input.qty > left) throw fieldError('qty', `Only ${left} pieces are left to send on ${job.poNo}`);
      }
      const [row] = await tx
        .insert(dispatches)
        .values({ ...input, createdBy: req.auth!.adminId })
        .returning();
      return { id: row!.id, ref: `${job.jobNo} (${input.invoiceNo})`, result: { id: row!.id } };
    });
    sendOk(res, result, 201);
  }),
);

dispatchesRouter.put(
  '/:id',
  requirePermission('dispatch.edit'),
  asyncRoute(async (req, res) => {
    const id = uuidParam(req);
    const input = parse(dispatchEditSchema, req.body);
    const result = await change(req, 'dispatch.updated', {}, async (tx) => {
      await refuseFutureDate(input.date, 'date', 'The dispatch date', tx);
      const [row] = await tx.update(dispatches).set(input).where(eq(dispatches.id, id)).returning();
      if (!row) throw errors.notFound('Dispatch');
      return { id, ref: row.invoiceNo, result: { id } };
    });
    sendOk(res, result);
  }),
);

dispatchesRouter.delete(
  '/:id',
  requirePermission('dispatch.delete'),
  asyncRoute(async (req, res) => {
    const id = uuidParam(req);
    const result = await change(req, 'dispatch.deleted', {}, async (tx) => {
      const [row] = await tx.delete(dispatches).where(eq(dispatches.id, id)).returning();
      if (!row) throw errors.notFound('Dispatch');
      return { id, ref: row.invoiceNo, result: { deleted: true } };
    });
    sendOk(res, result);
  }),
);
