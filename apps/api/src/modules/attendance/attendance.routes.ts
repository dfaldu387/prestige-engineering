import { Router } from 'express';
import { and, eq, sql } from 'drizzle-orm';
import { attendanceSchema, monthSchema, type AttendanceRow, type RosterEmployee } from '@abvigor/shared';
import { attendance } from '../../database/schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { fieldError, refuseFutureDate, rowsOf } from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { sendOk } from '../../utils/response.js';

export const attendanceRouter = Router();
attendanceRouter.use(asyncRoute(authenticate));

/**
 * @openapi
 * /attendance:
 *   get:
 *     tags: [Attendance]
 *     summary: Employees and their attendance for a month (YYYY-MM)
 *     parameters:
 *       - { name: month, in: query, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Employees and marked days }
 *   put:
 *     tags: [Attendance]
 *     summary: Save one day for many employees. A blank status clears the day.
 *     responses:
 *       200: { description: Number of rows saved }
 */
attendanceRouter.get(
  '/',
  requirePermission('people.view'),
  asyncRoute(async (req, res) => {
    const { month } = parse(monthSchema, req.query);
    const first = `${month}-01`;
    const inMonth = sql`a.date >= ${first}::date and a.date < ${first}::date + interval '1 month'`;
    const rows = await rowsOf<AttendanceRow>(
      sql`select a.employee_id as "employeeId", a.date::text as date, a.status, a.ot1::float8 as ot1, a.ot2::float8 as ot2, a.tiffin
          from attendance a where ${inMonth}`,
    );
    // People who left stay on the sheet of the months they worked. Those with a line in the attendance
    // workbook are always sent, so the export can clear or reuse that line.
    const employees = await rowsOf<RosterEmployee>(
      sql`select e.id, e.code, e.name, e.department,
            e.shift_hours::float8 as "shiftHours", e.card_no as "cardNo", e.is_active as "isActive", e.template_row as "templateRow"
          from employees e
          where e.is_active or e.template_row is not null or exists (select 1 from attendance a where a.employee_id = e.id and ${inMonth})
          order by lower(e.name)`,
    );
    sendOk(res, { employees, rows });
  }),
);

attendanceRouter.put(
  '/',
  requirePermission('people.edit'),
  asyncRoute(async (req, res) => {
    const { date, rows } = parse(attendanceSchema, req.body);
    const result = await change(req, 'attendance.saved', { inUse: 'An employee no longer exists' }, async (tx) => {
      await refuseFutureDate(date, 'date', 'Attendance', tx);
      for (const [i, row] of rows.entries()) {
        if (!row.status) {
          if (row.ot1 || row.ot2 || row.tiffin)
            throw fieldError(`rows.${i}.status`, 'Mark the attendance of everyone with overtime or tiffin');
          await tx.delete(attendance).where(and(eq(attendance.employeeId, row.employeeId), eq(attendance.date, date)));
          continue;
        }
        const values = { status: row.status, ot1: row.ot1, ot2: row.ot2, tiffin: row.tiffin };
        await tx
          .insert(attendance)
          .values({ employeeId: row.employeeId, date, ...values })
          .onConflictDoUpdate({
            target: [attendance.employeeId, attendance.date],
            set: { ...values, updatedAt: new Date() },
          });
      }
      return { id: date, ref: date, result: { saved: rows.length } };
    });
    sendOk(res, result);
  }),
);
