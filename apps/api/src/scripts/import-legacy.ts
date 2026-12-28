/**
 * Brings the employees, with their line in the attendance workbook, from the old app's SQLite file.
 *
 *   npm run db:import-legacy [-- path/to/AB_VIGOR_ERP.sqlite]
 *
 * The old file is opened read-only. Employees already present (same name) are skipped, so it can be run again.
 */
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { db, pool } from '../database/db.js';
import { employees } from '../database/schema.js';
import { nextNumber } from '../utils/query.js';

const file = process.argv[2] ?? fileURLToPath(new URL('../../../../Database/AB_VIGOR_ERP.sqlite', import.meta.url));

type Legacy = Partial<
  Record<
    'employeeNo' | 'department' | 'designation' | 'mobile' | 'email' | 'joinDate' | 'shift' | 'remarks' | 'status',
    string
  >
> & {
  name?: string;
  templateRow?: number;
};

async function main() {
  const old = new DatabaseSync(file, { readOnly: true });
  const people = old
    .prepare('select data from employees order by id')
    .all()
    .map((r) => JSON.parse(String(r.data)) as Legacy);
  const others = ['masterParts', 'jobworkEntries', 'setupReports', 'finalReports', 'buyerPOs', 'attendance'].filter(
    (t) => {
      try {
        return Number(old.prepare(`select count(*) as n from "${t}"`).get()?.n) > 0;
      } catch {
        return false;
      }
    },
  );
  old.close();
  let added = 0;
  await db.transaction(async (tx) => {
    for (const p of people) {
      const name = p.name?.trim();
      if (!name) continue;
      const same = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(
          sql`lower(${employees.name}) = lower(${name}) and ${employees.templateRow} is not distinct from ${p.templateRow ?? null}`,
        );
      if (same.length) continue;
      await tx.insert(employees).values({
        code: await nextNumber(tx, 'employees', 'EMP-', 4),
        name,
        department: p.department || null,
        designation: p.designation || null,
        mobile: p.mobile || null,
        email: p.email || null,
        joinDate: p.joinDate || null,
        shift: p.shift || null,
        remarks: p.remarks || null,
        isActive: (p.status ?? 'ACTIVE').toUpperCase() !== 'INACTIVE',
        templateRow: p.templateRow ?? null,
      });
      added++;
    }
  });
  console.log(`[import] ${added} employees added, ${people.length - added} already there`);
  if (others.length)
    console.warn(`[import] NOT imported, enter these by hand or ask for a converter: ${others.join(', ')}`);
}

main()
  .catch((err: unknown) => {
    console.error('[import] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
