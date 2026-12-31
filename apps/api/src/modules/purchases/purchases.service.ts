import type { Request } from 'express';
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import {
  isInterState,
  lineTaxable,
  purchaseOrderTotals,
  sumTaxed,
  taxLine,
  type OpenOrderLine,
  type Purchase,
  type PurchaseInput,
  type PurchaseListItem,
  type PurchaseQuery,
} from '@abvigor/shared';
import type { Tx } from '../../database/db.js';
import { parties, purchaseLines, purchases } from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import {
  fieldError,
  matches,
  natural,
  nextNumber,
  refuseFutureDate,
  rowsOf,
  sortOrder,
  type SortColumns,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { paginationMeta } from '../../utils/response.js';
import { PARTY_ON_PAPER } from '../masters/masters.query.js';

const NEWEST = sql`b.date desc, ${natural(sql`b.number`)} desc`;
const TAXABLE = sql`(select sum(l.taxable) from purchase_lines l where l.purchase_id = b.id) - b.discount`;
const SORT: SortColumns = {
  number: natural(sql`b.number`),
  date: sql`b.date`,
  supplier: natural(sql`p.name`),
  reference: natural(sql`b.reference`),
  delivery: sql`b.delivery_date`,
  taxable: TAXABLE,
  total: sql`b.total`,
  state: sql`array_position(array['pending', 'part', 'billed', 'closed'], s.state)`,
};
/** How far order `b` is billed, as `s.state`. A line without a quantity counts as billed once a bill is against it. */
const BILLED = sql`left join lateral (
  select case when b.closed then 'closed' when bool_and(coalesce(x.n > 0 and x.qty >= coalesce(l.qty, 0), false)) then 'billed'
    when bool_or(x.n > 0) then 'part' else 'pending' end as state
  from purchase_lines l
  cross join lateral (
    select count(*) as n, coalesce(sum(y.qty), 0) as qty from purchase_lines y where y.order_line_id = l.id
  ) x
  where l.purchase_id = b.id and b.kind = 'order' having count(*) > 0
) s on true`;
const STATE = { open: ['pending', 'part'], billed: ['billed'], closed: ['closed'] };

/** A bill can only be against orders given to the same supplier. */
async function checkOrderLines(lines: Array<{ orderLineId: string | null }>, supplierId: string, tx: Tx) {
  const ids = lines.flatMap((l) => l.orderLineId ?? []);
  if (!ids.length) return;
  const own = await tx
    .select({ id: purchaseLines.id })
    .from(purchaseLines)
    .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .where(and(inArray(purchaseLines.id, ids), eq(purchases.kind, 'order'), eq(purchases.supplierId, supplierId)));
  const wrong = lines.findIndex((l) => l.orderLineId && !own.some((o) => o.id === l.orderLineId));
  if (wrong >= 0) throw fieldError(`lines.${wrong}.orderLineId`, 'Choose an order given to this supplier');
}

export const purchasesService = {
  async list(q: PurchaseQuery) {
    const rows = await rowsOf<PurchaseListItem & { count: number }>(sql`
      select b.id, b.number, b.date::text as date, p.name as "supplierName", b.reference,
        b.delivery_date::text as "deliveryDate",
        (select count(*) from purchase_lines l where l.purchase_id = b.id)::int as items,
        (${TAXABLE})::float8 as taxable, b.total::float8 as total, s.state, (count(*) over ())::int as count
      from purchases b join parties p on p.id = b.supplier_id ${BILLED}
      where b.kind = ${q.kind} and ${q.supplierId ? sql`b.supplier_id = ${q.supplierId}` : sql`true`}
        and ${q.state ? inArray(sql`s.state`, STATE[q.state]) : sql`true`}
        and ${matches(
          q.search,
          sql`b.number`,
          sql`p.name`,
          sql`b.reference`,
          sql`(select string_agg(l.item, ' ') from purchase_lines l where l.purchase_id = b.id)`,
        )}
      order by ${sortOrder(q, SORT, NEWEST)} limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`);
    const items = rows.map(({ count: _count, ...row }) => row);
    return { items, meta: paginationMeta(q.page, q.pageSize, rows[0]?.count ?? 0) };
  },

  async get(id: string): Promise<Purchase> {
    const [row] = await rowsOf<Purchase>(sql`
      select b.id, b.kind, b.supplier_id as "supplierId", ${PARTY_ON_PAPER} as supplier, b.number, b.date::text as date,
        b.reference, b.order_date::text as "orderDate", b.delivery_date::text as "deliveryDate",
        b.delivery_at as "deliveryAt", b.payment_term as "paymentTerm", b.discount::float8 as discount,
        b.total::float8 as total, b.note, b.attachments, b.closed, s.state,
        (select json_agg(json_build_object('id', l.id, 'orderLineId', l.order_line_id, 'item', l.item, 'hsn', l.hsn, 'qty', l.qty, 'rate', l.rate,
          'packing', l.packing, 'discount', l.discount, 'taxable', l.taxable, 'gst', l.gst,
          'orderId', o.id, 'orderNo', o.number,
          'billed', (select coalesce(sum(y.qty), 0) from purchase_lines y where y.order_line_id = l.id)) order by l.sequence)
         from purchase_lines l
         left join purchase_lines ol on ol.id = l.order_line_id left join purchases o on o.id = ol.purchase_id
         where l.purchase_id = b.id) as lines,
        coalesce((select json_agg(json_build_object('id', x.id, 'number', x.number, 'date', x.date, 'item', y.item,
          'qty', y.qty, 'taxable', y.taxable) order by x.date, x.number, y.sequence)
         from purchase_lines l join purchase_lines y on y.order_line_id = l.id join purchases x on x.id = y.purchase_id
         where l.purchase_id = b.id), '[]') as bills
      from purchases b join parties p on p.id = b.supplier_id ${BILLED} where b.id = ${id}`);
    if (!row) throw errors.notFound('Purchase');
    return row;
  },

  /** What a supplier has still to bill, offered while his bill is entered. */
  orderLines: (supplierId: string, billId?: string) =>
    rowsOf<OpenOrderLine>(sql`
      select l.id, b.number as "orderNo", b.date::text as "orderDate", l.item, l.hsn, l.qty::float8 as qty,
        l.rate::float8 as rate, l.gst::float8 as gst, x.qty::float8 as billed
      from purchases b join purchase_lines l on l.purchase_id = b.id
      cross join lateral (
        select coalesce(sum(y.qty) filter (where y.purchase_id is distinct from ${billId ?? null}::uuid), 0) as qty,
          count(*) filter (where y.purchase_id is distinct from ${billId ?? null}::uuid) as others,
          count(*) filter (where y.purchase_id = ${billId ?? null}::uuid) as own
        from purchase_lines y where y.order_line_id = l.id
      ) x
      where b.kind = 'order' and b.supplier_id = ${supplierId}
        and (x.own > 0 or (not b.closed and (x.others = 0 or x.qty < l.qty)))
      order by ${NEWEST}, l.sequence limit 500`),

  async save(id: string | null, input: PurchaseInput, req: Request): Promise<Purchase> {
    const isOrder = input.kind === 'order';
    const savedId = await change(
      req,
      `purchase.${id ? 'updated' : 'created'}`,
      {
        duplicate: isOrder
          ? 'A purchase order with that number already exists'
          : 'This bill of the supplier is already entered',
        inUse: 'A bill is entered against an item you removed. Take it off that bill first.',
      },
      async (tx) => {
        await refuseFutureDate(input.date, 'date', isOrder ? 'The order date' : 'The bill date', tx);
        if (input.deliveryDate && input.deliveryDate < input.date)
          throw fieldError('deliveryDate', 'Delivery cannot be before the order date');
        const [supplier] = await tx.select().from(parties).where(eq(parties.id, input.supplierId));
        if (supplier?.kind !== 'supplier') throw fieldError('supplierId', 'Select the supplier');
        const old = id ? (await tx.select().from(purchases).where(eq(purchases.id, id)).for('update'))[0] : null;
        if (id && old?.kind !== input.kind) throw errors.notFound('Purchase');

        const { lines: given, total, number, ...rest } = input;
        const lines = given.map(({ id: lineId, ...l }) => ({
          ...l,
          lineId,
          orderLineId: isOrder ? null : l.orderLineId,
          taxable: l.taxable ?? lineTaxable(l)!,
        }));
        await checkOrderLines(lines, input.supplierId, tx);
        if (isOrder && old && old.supplierId !== input.supplierId) {
          const [bill] = await rowsOf(
            sql`select 1 from purchase_lines y join purchase_lines l on l.id = y.order_line_id where l.purchase_id = ${old.id} limit 1`,
            tx,
          );
          if (bill) throw fieldError('supplierId', 'Bills of this supplier are entered against the order');
        }
        const away = isInterState(supplier);
        const billed = () =>
          sumTaxed(
            lines.map((l) => taxLine(l.taxable, l.gst, away)),
            away,
          ).net;
        const head = {
          ...rest,
          number: number ?? old?.number ?? (await nextNumber(tx, 'purchases', 'PI-', 0, sql`kind = 'order'`)),
          discount: isOrder ? rest.discount : 0,
          total: total ?? (isOrder ? purchaseOrderTotals(lines, rest.discount, away).total : Math.round(billed())),
        };
        const [row] = id
          ? await tx
              .update(purchases)
              .set({ ...head, updatedAt: new Date() })
              .where(eq(purchases.id, id))
              .returning()
          : await tx
              .insert(purchases)
              .values({ ...head, createdBy: req.auth!.adminId })
              .returning();
        // Lines keep their id, because bills point at the lines of an order.
        const mine = eq(purchaseLines.purchaseId, row!.id);
        const had = new Set(
          (await tx.select({ id: purchaseLines.id }).from(purchaseLines).where(mine)).map((l) => l.id),
        );
        const kept = lines.flatMap(({ lineId }) => (lineId && had.has(lineId) ? [lineId] : []));
        await tx.delete(purchaseLines).where(kept.length ? and(mine, notInArray(purchaseLines.id, kept)) : mine);
        for (const [sequence, { lineId, ...l }] of lines.entries()) {
          const values = { ...l, purchaseId: row!.id, sequence };
          if (lineId && had.delete(lineId))
            await tx.update(purchaseLines).set(values).where(eq(purchaseLines.id, lineId));
          else await tx.insert(purchaseLines).values(values);
        }
        return { id: row!.id, ref: row!.number, result: row!.id };
      },
    );
    return this.get(savedId);
  },

  async setClosed(id: string, closed: boolean, req: Request): Promise<Purchase> {
    await change(req, `purchase.${closed ? 'closed' : 'reopened'}`, {}, async (tx) => {
      const [row] = await tx
        .update(purchases)
        .set({ closed, updatedAt: new Date() })
        .where(and(eq(purchases.id, id), eq(purchases.kind, 'order')))
        .returning();
      if (!row) throw errors.notFound('Purchase order');
      return { id, ref: row.number, result: null };
    });
    return this.get(id);
  },

  remove: (id: string, req: Request) =>
    change(
      req,
      'purchase.deleted',
      { inUse: 'Bills are entered against this order. Close it instead.' },
      async (tx) => {
        const [row] = await tx.delete(purchases).where(eq(purchases.id, id)).returning();
        if (!row) throw errors.notFound('Purchase');
        return { id, ref: row.number, result: null };
      },
    ),
};
