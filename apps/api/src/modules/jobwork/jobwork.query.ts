import { sql, type SQL } from 'drizzle-orm';
import type { Jobwork } from '@abvigor/shared';
import { rowsOf } from '../../utils/query.js';

export const jobworkList = (where: SQL, limit: SQL = sql``): Promise<Array<Jobwork & { total: number }>> =>
  rowsOf(sql`
    select w.id, w.challan_no as "challanNo", w.out_date::text as "outDate", w.job_id as "jobId", j.job_no as "jobNo",
      w.processor_id as "processorId", v.name as "processorName", w.part_id as "partId", p.part_no as "partNo",
      p.name as "partName", w.process, w.out_pcs as "outPcs", w.out_kgs::float8 as "outKgs",
      w.weight_grams::float8 as "weightGrams", w.packing, w.due_date::text as "dueDate", w.invoice_no as "invoiceNo",
      w.invoice_received as "invoiceReceived",
      w.checked_by as "checkedBy", w.remarks, w.attachments, coalesce(w.entered_by, a.full_name) as "enteredBy",
      coalesce(r.pcs, 0)::int as "inPcs", coalesce(r.kgs, 0)::float8 as "inKgs", coalesce(r.receipts, '[]') as receipts,
      (count(*) over ())::int as total
    from jobwork w
    join parties v on v.id = w.processor_id
    join parts p on p.id = w.part_id
    left join jobs j on j.id = w.job_id
    left join admins a on a.id = w.created_by
    left join lateral (
      select sum(x.pcs) as pcs, sum(x.kgs) as kgs, json_agg(json_build_object(
        'id', x.id, 'date', x.date, 'challanNo', x.challan_no, 'pcs', x.pcs, 'kgs', x.kgs,
        'checkedBy', x.checked_by, 'attachments', x.attachments) order by x.date, x.created_at) as receipts
      from jobwork_receipts x where x.jobwork_id = w.id
    ) r on true
    where ${where}
    order by w.out_date desc, w.created_at desc ${limit}`);
