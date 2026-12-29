import type { Request } from 'express';
import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import {
  erpListSchema,
  productionReportSchema,
  type ProductionListItem,
  type ProductionNames,
  type ProductionReport,
  type ProductionReportInput,
  type ProductionRun,
} from '@abvigor/shared';
import { productionReports, productionRuns } from '../../database/schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { errors } from '../../utils/errors.js';
import {
  matches,
  refuseFutureDate,
  rowsOf,
  sortOrder,
  uuidParam,
  type Executor,
  type SortColumns,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta, sendOk } from '../../utils/response.js';

export const productionRouter = Router();
productionRouter.use(asyncRoute(authenticate));

const TARGET = sql`(3600 / (r.cycle_time + coalesce(r.loading_time, 0)) * r.hours)`;

const REPORT_SORT: SortColumns = {
  date: sql`p.date`,
  runs: sql`count(*)`,
  hours: sql`sum(r.hours)`,
  ot: sql`coalesce(sum(r.ot_hours), 0)`,
  actual: sql`sum(r.actual)`,
  target: sql`sum(${TARGET})`,
  rate: sql`sum(r.actual) / sum(${TARGET})`,
  low: sql`count(*) filter (where r.actual < 0.9 * ${TARGET})`,
};

async function getReport(id: string, executor?: Executor): Promise<ProductionReport> {
  const [report] = await rowsOf<Omit<ProductionReport, 'runs'>>(
    sql`select id, date::text as date, generator_note as "generatorNote", no_operator_note as "noOperatorNote",
          setting_note as "settingNote" from production_reports where id = ${id}`,
    executor,
  );
  if (!report) throw errors.notFound('Production report');
  const runs = await rowsOf<ProductionRun>(
    sql`select operator, is_ot as "isOt", machine, item, setup, cycle_time::float8 as "cycleTime",
          loading_time::float8 as "loadingTime", hours::float8 as hours, actual, setting_time::float8 as "settingTime",
          breakdown::float8 as breakdown, no_electricity::float8 as "noElectricity", ot_hours::float8 as "otHours"
        from production_runs where report_id = ${id} order by sequence`,
    executor,
  );
  return { ...report, runs };
}

function save(id: string | null, { runs, ...input }: ProductionReportInput, req: Request): Promise<ProductionReport> {
  return change(
    req,
    id ? 'production.updated' : 'production.created',
    { duplicate: 'There is already a production report for this date. Open that one to change it.' },
    async (tx) => {
      await refuseFutureDate(input.date, 'date', 'The report', tx);
      const [row] = id
        ? await tx
            .update(productionReports)
            .set({ ...input, updatedAt: new Date() })
            .where(eq(productionReports.id, id))
            .returning({ id: productionReports.id })
        : await tx.insert(productionReports).values(input).returning({ id: productionReports.id });
      if (!row) throw errors.notFound('Production report');
      if (id) await tx.delete(productionRuns).where(eq(productionRuns.reportId, id));
      await tx.insert(productionRuns).values(runs.map((r, sequence) => ({ ...r, reportId: row.id, sequence })));
      return { id: row.id, ref: input.date, result: await getReport(row.id, tx) };
    },
  );
}

/**
 * @openapi
 * /production:
 *   get:
 *     tags: [Production]
 *     summary: Daily production reports with their totals, newest first
 *     responses:
 *       200: { description: Paginated reports }
 *   post:
 *     tags: [Production]
 *     summary: Add the report of a day
 *     responses:
 *       201: { description: The report }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
productionRouter.get(
  '/',
  requirePermission('production.view'),
  asyncRoute(async (req, res) => {
    const q = parse(erpListSchema, req.query);
    const { page, pageSize, search } = q;
    const rows = await rowsOf<ProductionListItem & { total: number }>(sql`
      select p.id, p.date::text as date, count(*)::int as runs, sum(r.hours)::float8 as hours,
        coalesce(sum(r.ot_hours), 0)::float8 as "otHours", sum(r.actual)::int as actual,
        sum(${TARGET})::float8 as target, (count(*) filter (where r.actual < 0.9 * ${TARGET}))::int as low,
        (count(*) over ())::int as total
      from production_reports p join production_runs r on r.report_id = p.id
      where exists (select 1 from production_runs x where x.report_id = p.id
        and ${matches(search, sql`x.operator`, sql`x.machine`, sql`x.item`, sql`to_char(p.date, 'DD-MM-YYYY')`)})
      group by p.id order by ${sortOrder(q, REPORT_SORT, sql`p.date desc`)} limit ${pageSize} offset ${(page - 1) * pageSize}`);
    const total = rows[0]?.total ?? 0;
    sendOk(
      res,
      rows.map(({ total: _, ...row }) => row),
      200,
      paginationMeta(page, pageSize, total),
    );
  }),
);

/**
 * @openapi
 * /production/names:
 *   get:
 *     tags: [Production]
 *     summary: Operators, machines, items and setups to offer while typing
 *     responses:
 *       200: { description: Names from earlier reports and the masters }
 */
productionRouter.get(
  '/names',
  requirePermission('production.edit'),
  asyncRoute(async (_req, res) => {
    const [names] = await rowsOf<ProductionNames>(sql`select
      array(select operator from production_runs union select name from employees where is_active order by 1) as operators,
      array(select machine from production_runs union select number from machines where is_active order by 1) as machines,
      array(select item from production_runs union select name from parts where is_active order by 1) as items,
      array(select distinct setup from production_runs where setup is not null order by 1) as setups`);
    sendOk(res, names);
  }),
);

/**
 * @openapi
 * /production/{id}:
 *   get:
 *     tags: [Production]
 *     summary: One day's report
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: The report }
 *   put:
 *     tags: [Production]
 *     summary: Correct a report
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: The report }
 *   delete:
 *     tags: [Production]
 *     summary: Delete a report
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Deleted }
 */
productionRouter.get(
  '/:id',
  requirePermission('production.view'),
  asyncRoute(async (req, res) => sendOk(res, await getReport(uuidParam(req)))),
);
productionRouter.post(
  '/',
  requirePermission('production.edit'),
  asyncRoute(async (req, res) => sendOk(res, await save(null, parse(productionReportSchema, req.body), req), 201)),
);
productionRouter.put(
  '/:id',
  requirePermission('production.edit'),
  asyncRoute(async (req, res) => sendOk(res, await save(uuidParam(req), parse(productionReportSchema, req.body), req))),
);
productionRouter.delete(
  '/:id',
  requirePermission('production.delete'),
  asyncRoute(async (req, res) => {
    const id = uuidParam(req);
    await change(req, 'production.deleted', {}, async (tx) => {
      const [row] = await tx
        .delete(productionReports)
        .where(eq(productionReports.id, id))
        .returning({ date: productionReports.date });
      if (!row) throw errors.notFound('Production report');
      return { id, ref: row.date, result: null };
    });
    sendOk(res, { deleted: true });
  }),
);
