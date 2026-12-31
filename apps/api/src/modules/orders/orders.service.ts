import type { Request } from 'express';
import { eq, sql, type SQL } from 'drizzle-orm';
import {
  piecesOf,
  type BuyerOrder,
  type BuyerOrderExportLine,
  type BuyerOrderInput,
  type BuyerOrderLine,
  type BuyerOrderListItem,
  type OrderQuery,
} from '@abvigor/shared';
import type { Tx } from '../../database/db.js';
import { buyerOrderLines, buyerOrders, parties, parts } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import {
  fieldError,
  matches,
  natural,
  nextNumber,
  refuseFutureDate,
  rowsOf,
  sortOrder,
  type Executor,
  type SortColumns,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta } from '../../utils/response.js';
import { PARTY_ON_PAPER } from '../masters/masters.query.js';
import { listJobs } from '../jobs/jobs.service.js';
import { dispatchList } from '../dispatches/dispatches.query.js';

/** Per order line: pieces on job cards, passed by final inspection, and sent. */
const PROGRESS = sql`left join lateral (
  select coalesce(sum(case when j.cancelled_at is not null then 0
                           when j.closed_at is not null then x.sent else j.qty end), 0)::int as planned,
         coalesce(sum(x.passed), 0)::int as accepted, coalesce(sum(x.sent), 0)::int as sent,
         greatest(coalesce(sum(x.sent), 0), round(l.pcs * l.invoiced_qty / l.qty))::int as dispatched
  from jobs j
  cross join lateral (
    select (select coalesce(sum(accepted_qty), 0) from inspections
             where job_id = j.id and kind = 'finalqc' and status <> 'rejected') as passed,
           (select coalesce(sum(qty), 0) from dispatches where job_id = j.id) as sent
  ) x
  where j.order_line_id = l.id
) g on true`;

const STATE = sql`case when bool_or(o.cancelled_at is not null) then 'cancelled'
  when bool_or(l.invoiced_qty > l.qty) then 'over'
  when bool_and(l.invoiced_qty >= l.qty or g.sent >= l.pcs) then 'completed'
  when sum(g.sent) > 0 or sum(l.invoiced_qty) > 0 then 'partial' else 'open' end`;

const NEWEST = sql`o.po_date desc, o.created_at desc`;
const ORDER_SORT: SortColumns = {
  po: natural(sql`o.po_no`),
  buyer: natural(sql`c.name`),
  delivery: sql`o.delivery_date`,
  items: sql`count(*)`,
  qty: sql`sum(l.pcs)`,
  invoice: natural(sql`o.sales_invoice_no`),
  sent: sql`sum(g.dispatched)`,
  state: STATE,
};

const orderRows = (where: SQL, having: SQL, limit: SQL, order: SQL = NEWEST) =>
  rowsOf<BuyerOrderListItem & { total: number }>(sql`
    select o.id, o.po_no as "poNo", o.po_date::text as "poDate", o.delivery_date::text as "deliveryDate",
      c.name as "customerName", o.sales_invoice_no as "salesInvoiceNo", count(*)::int as items, sum(l.pcs)::int as qty, sum(g.planned)::int as planned,
      sum(g.dispatched)::int as dispatched, ${STATE} as state, (count(*) over ())::int as total
    from buyer_orders o
    join parties c on c.id = o.customer_id
    join buyer_order_lines l on l.order_id = o.id
    ${PROGRESS}
    where ${where}
    group by o.id, c.name
    having ${having}
    order by ${order} ${limit}`);

const LINE = sql`l.id, l.type, l.part_id as "partId", p.part_no as "partNo", p.name as "partName",
          l.buyer_part_no as "buyerPartNo", l.description, l.qty::float8 as qty, l.unit, l.pcs, g.planned, g.accepted, g.sent, g.dispatched,
          l.invoiced_qty::float8 as "invoicedQty", l.hsn, l.rate::float8 as rate, l.gst::float8 as gst`;

const lineRows = (orderId: string, executor?: Executor) =>
  rowsOf<BuyerOrderLine>(
    sql`select ${LINE}
        from buyer_order_lines l join parts p on p.id = l.part_id ${PROGRESS}
        where l.order_id = ${orderId} order by l.sequence`,
    executor,
  );

async function lock(id: string, tx: Tx) {
  const [order] = await tx.select().from(buyerOrders).where(eq(buyerOrders.id, id)).for('update');
  if (!order) throw errors.notFound('Buyer order');
  return order;
}

export const ordersService = {
  async list(q: OrderQuery) {
    const rows = await orderRows(
      matches(
        q.search,
        sql`o.po_no`,
        sql`c.name`,
        sql`o.sales_invoice_no`,
        sql`(select string_agg(p.part_no || ' ' || p.name, ' ') from buyer_order_lines x join parts p on p.id = x.part_id where x.order_id = o.id)`,
      ),
      q.state ? sql`${STATE} = ${q.state}` : sql`true`,
      sql`limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`,
      sortOrder(q, ORDER_SORT, NEWEST),
    );
    const items = rows.map(({ total: _total, ...row }) => row);
    return { items, meta: paginationMeta(q.page, q.pageSize, rows[0]?.total ?? 0) };
  },

  async get(id: string): Promise<BuyerOrder> {
    const [summary] = await orderRows(sql`o.id = ${id}`, sql`true`, sql``);
    if (!summary) throw errors.notFound('Buyer order');
    const [head] = await rowsOf<
      Pick<
        BuyerOrder,
        | 'company'
        | 'customer'
        | 'customerId'
        | 'currency'
        | 'remarks'
        | 'attachments'
        | 'salesInvoiceNo'
        | 'salesInvoiceDate'
      >
    >(
      sql`select o.company, o.customer_id as "customerId", ${PARTY_ON_PAPER} as customer, o.currency, o.remarks, o.attachments,
            o.sales_invoice_no as "salesInvoiceNo", o.sales_invoice_date::text as "salesInvoiceDate"
          from buyer_orders o join parties p on p.id = o.customer_id where o.id = ${id}`,
    );
    const [lines, dispatches, jobs, history] = await Promise.all([
      lineRows(id),
      dispatchList(sql`o.id = ${id}`),
      listJobs(sql`o.id = ${id}`),
      rowsOf<BuyerOrder['history'][number]>(
        sql`select h.id::text as id, h.action, a.full_name as by, h.created_at as at
            from activity_logs h left join admins a on a.id = h.actor_id
            where h.entity_type = 'order' and h.entity_id = ${id} order by h.created_at desc limit 50`,
      ),
    ]);
    const { poNo, poDate, deliveryDate, customerName, state } = summary;
    return { id, poNo, poDate, deliveryDate, customerName, state, ...head!, lines, dispatches, jobs, history };
  },

  /** Every item of every order with its sales invoices, for the Excel register. */
  exportLines: () =>
    rowsOf<BuyerOrderExportLine>(
      sql`select ${LINE}, l.order_id as "orderId", o.currency, o.remarks,
            concat_ws(', ', o.sales_invoice_no, (select string_agg(distinct d.invoice_no, ', ')
              from dispatches d join jobs j on j.id = d.job_id where j.order_line_id = l.id)) as invoices
          from buyer_order_lines l join buyer_orders o on o.id = l.order_id join parts p on p.id = l.part_id ${PROGRESS}
          order by o.po_date desc, o.created_at desc, l.sequence`,
    ),

  /** Order items that still need a job card, for raising jobs. */
  openLines: () =>
    rowsOf(sql`
      select l.id, o.id as "orderId", o.po_no as "poNo", c.name as "customerName", o.delivery_date::text as "deliveryDate",
        l.part_id as "partId", p.part_no as "partNo", p.name as "partName", l.pcs as qty, g.planned
      from buyer_order_lines l
      join buyer_orders o on o.id = l.order_id
      join parties c on c.id = o.customer_id
      join parts p on p.id = l.part_id
      ${PROGRESS}
      where o.cancelled_at is null and g.planned < l.pcs
      order by o.delivery_date nulls last, o.po_date, l.sequence`),

  async save(id: string | null, input: BuyerOrderInput, req: Request): Promise<BuyerOrder> {
    const savedId = await change(
      req,
      `order.${id ? 'updated' : 'created'}`,
      { duplicate: 'This buyer already has an order with that PO number', inUse: 'A selected part no longer exists' },
      async (tx) => {
        await refuseFutureDate(input.poDate, 'poDate', 'The PO date', tx);
        if (input.deliveryDate && input.deliveryDate < input.poDate)
          throw fieldError('deliveryDate', 'Delivery cannot be before the PO date');
        if (input.salesInvoiceDate)
          await refuseFutureDate(input.salesInvoiceDate, 'salesInvoiceDate', 'The sales invoice date', tx);
        const [party] = await tx.select().from(parties).where(eq(parties.id, input.customerId));
        if (party?.kind !== 'customer') throw fieldError('customerId', 'Select the buyer');
        const { lines, ...rest } = input;
        const old = id ? await lock(id, tx) : null;
        const poNo =
          input.poNo ?? old?.poNo ?? (await nextNumber(tx, 'buyer_orders', `ABV-BPO-${input.poDate.slice(0, 4)}-`, 6));
        const head = { ...rest, poNo };
        let orderId = id;
        if (id && old) {
          if (old.cancelledAt) throw errors.conflict('This buyer order is cancelled');
          await tx
            .update(buyerOrders)
            .set({ ...head, updatedAt: new Date() })
            .where(eq(buyerOrders.id, id));
        } else {
          const [row] = await tx
            .insert(buyerOrders)
            .values({ ...head, createdBy: req.auth!.adminId })
            .returning();
          orderId = row!.id;
        }
        await saveLines(orderId!, lines, tx);
        return { id: orderId!, ref: poNo, result: orderId! };
      },
    );
    return this.get(savedId);
  },

  async cancel(id: string, cancelled: boolean, req: Request): Promise<BuyerOrder> {
    await change(req, `order.${cancelled ? 'cancelled' : 'reopened'}`, {}, async (tx) => {
      const order = await lock(id, tx);
      if (cancelled) {
        const open = (await listJobs(sql`o.id = ${id}`)).filter((j) => j.status === 'open');
        if (open.length) throw errors.conflict(`Close or cancel job card ${open.map((j) => j.jobNo).join(', ')} first`);
      }
      await tx
        .update(buyerOrders)
        .set({ cancelledAt: cancelled ? new Date() : null, updatedAt: new Date() })
        .where(eq(buyerOrders.id, id));
      return { id, ref: order.poNo, result: null };
    });
    return this.get(id);
  },
};

/** Keeps the ids of existing lines, because job cards point at them. */
async function saveLines(orderId: string, lines: BuyerOrderInput['lines'], tx: Tx) {
  await tx.execute(sql`select id from buyer_order_lines where order_id = ${orderId} for update`);
  const before = await lineRows(orderId, tx);
  const jobbed = new Set(
    (
      await rowsOf<{ id: string }>(
        sql`select distinct j.order_line_id as id from jobs j join buyer_order_lines l on l.id = j.order_line_id
            where l.order_id = ${orderId}`,
        tx,
      )
    ).map((r) => r.id),
  );
  const kept = new Set(lines.map((l) => l.id));
  for (const old of before) {
    if (kept.has(old.id)) continue;
    if (jobbed.has(old.id)) throw fieldError('lines', `${old.partNo} has job cards, so its item cannot be removed`);
    await tx.delete(buyerOrderLines).where(eq(buyerOrderLines.id, old.id));
  }
  for (const [i, { id, ...line }] of lines.entries()) {
    const old = before.find((b) => b.id === id);
    // Kept when nothing about the quantity changed, so a corrected part weight cannot move an old order.
    const same = old && old.partId === line.partId && old.qty === line.qty && old.unit === line.unit;
    const values = { ...line, pcs: same ? old.pcs : await linePieces(line, tx) };
    if (id && !old) throw fieldError(`lines.${i}.partId`, 'This item belongs to another order');
    if (!old) {
      await tx.insert(buyerOrderLines).values({ ...values, orderId, sequence: i + 1 });
      continue;
    }
    if (jobbed.has(old.id) && old.partId !== values.partId)
      throw fieldError(`lines.${i}.partId`, 'The part cannot change once job cards were raised');
    if (values.pcs < old.sent) throw fieldError(`lines.${i}.qty`, `${old.sent} pieces were already dispatched`);
    await tx
      .update(buyerOrderLines)
      .set({ ...values, sequence: i + 1 })
      .where(eq(buyerOrderLines.id, old.id));
  }
}

async function linePieces(line: Omit<BuyerOrderInput['lines'][number], 'id'>, tx: Tx) {
  const [part] = await tx.select({ grams: parts.weightGrams }).from(parts).where(eq(parts.id, line.partId));
  return piecesOf(line.qty, line.unit, part?.grams ?? null);
}
