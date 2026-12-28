import { sql, type SQL } from 'drizzle-orm';
import type { InspectionListItem } from '@abvigor/shared';
import { rowsOf } from '../../utils/query.js';

export const INSPECTION_COLUMNS = sql`i.id, i.kind, i.report_no as "reportNo", i.date::text as date, i.job_id as "jobId",
  j.job_no as "jobNo", i.part_id as "partId", p.part_no as "partNo", p.name as "partName", i.heat_no as "heatNo",
  s.name as "supplierName", m.number || ' · ' || m.name as machine, e.name as operator, i.shift,
  i.lot_qty as "lotQty", i.accepted_qty as "acceptedQty", i.status, i.inspected_by as "inspectedBy"`;

export const INSPECTION_FROM = sql`from inspections i
  join parts p on p.id = i.part_id
  left join jobs j on j.id = i.job_id
  left join parties s on s.id = i.supplier_id
  left join machines m on m.id = i.machine_id
  left join employees e on e.id = i.employee_id`;

export const inspectionList = (where: SQL): Promise<InspectionListItem[]> =>
  rowsOf(sql`select ${INSPECTION_COLUMNS} ${INSPECTION_FROM} where ${where} order by i.date desc, i.created_at desc`);
