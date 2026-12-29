import { sql, type SQL } from 'drizzle-orm';
import type { Dispatch } from '@abvigor/shared';
import { natural, rowsOf, type SortColumns } from '../../utils/query.js';

export const NEWEST_DISPATCH = sql`d.date desc, d.created_at desc`;
export const DISPATCH_SORT: SortColumns = {
  invoice: natural(sql`d.invoice_no`),
  buyer: natural(sql`coalesce(c.name, pc.name)`),
  part: natural(sql`p.part_no`),
  job: natural(sql`j.job_no`),
  qty: sql`d.qty`,
  vehicle: natural(sql`d.vehicle_no`),
};

export const dispatchList = (
  where: SQL,
  limit: SQL = sql``,
  order: SQL = NEWEST_DISPATCH,
): Promise<Array<Dispatch & { total: number }>> =>
  rowsOf(sql`
    select d.id, d.date::text as date, d.job_id as "jobId", j.job_no as "jobNo", p.part_no as "partNo",
      p.name as "partName", coalesce(c.name, pc.name) as "customerName", o.id as "orderId", o.po_no as "poNo", d.qty,
      d.invoice_no as "invoiceNo", d.vehicle_no as "vehicleNo", d.remarks, d.attachments, (count(*) over ())::int as total
    from dispatches d
    join jobs j on j.id = d.job_id
    join parts p on p.id = j.part_id
    left join parties pc on pc.id = p.customer_id
    left join buyer_order_lines l on l.id = j.order_line_id
    left join buyer_orders o on o.id = l.order_id
    left join parties c on c.id = o.customer_id
    where ${where}
    order by ${order} ${limit}`);
