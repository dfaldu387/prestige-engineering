import type { Request } from 'express';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '../database/db.js';
import { parse } from '../middleware/validate.js';
import { errors } from './errors.js';

export type Executor = typeof db | Tx;

/** The shop's calendar date. Day counts must not depend on the server's time zone. */
export const SHOP_TODAY = sql`(now() at time zone 'Asia/Kolkata')::date`;

/** Runs hand-written SQL. Cast dates to text and numerics to float8 in the query: the driver returns neither usably. */
export async function rowsOf<T>(query: SQL, executor: Executor = db): Promise<T[]> {
  const { rows } = await executor.execute(query);
  return rows as T[];
}

export async function shopToday(executor: Executor = db): Promise<string> {
  const [row] = await rowsOf<{ today: string }>(sql`select ${SHOP_TODAY}::text as today`, executor);
  return row!.today;
}

export const fieldError = (path: string, message: string) => errors.validation(message, [{ path, message }]);

export async function refuseFutureDate(day: string, path: string, label: string, executor: Executor = db) {
  if (day > (await shopToday(executor))) throw fieldError(path, `${label} cannot be in the future`);
}

/** A case-insensitive "contains" test over several columns. */
export function matches(search: string, ...columns: SQL[]): SQL {
  if (!search) return sql`true`;
  const term = `%${search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return sql`(${sql.join(
    columns.map((c) => sql`${c} ilike ${term}`),
    sql` or `,
  )})`;
}

/** Text in the order people expect: case ignored, and numbers inside it by value, so JC-9 comes before JC-10. */
export const natural = (text: SQL) =>
  sql`regexp_replace(regexp_replace(lower(${text}), '([0-9]+)', '000000000000000\\1', 'g'), '[0-9]*([0-9]{15})', '\\1', 'g')`;

export type SortColumns = Record<string, SQL>;

/**
 * What to put after "order by": the asked column if the list has it, blanks last, then the list's usual order
 * so that rows which are equal keep their places from page to page.
 */
export function sortOrder(q: { sortBy?: string; sortDir: 'asc' | 'desc' }, columns: SortColumns, usual: SQL): SQL {
  const column = q.sortBy && Object.hasOwn(columns, q.sortBy) ? columns[q.sortBy] : undefined;
  return column ? sql`${column} ${sql.raw(q.sortDir)} nulls last, ${usual}` : usual;
}

const NUMBER_COLUMNS = {
  jobs: 'job_no',
  inspections: 'report_no',
  parties: 'code',
  employees: 'code',
  buyer_orders: 'po_no',
  jobwork: 'challan_no',
  purchases: 'number',
} as const;

/** Indian financial year of a date, e.g. 26-27. */
export function financialYear(day: string): string {
  const year = Number(day.slice(2, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
  return `${String(year).padStart(2, '0')}-${String(year + 1).padStart(2, '0')}`;
}

/**
 * Next number in a document series, e.g. JC/26-27/42. Continues from the highest number already
 * used, so typing the first one by hand is enough to carry on from the paper records.
 */
export async function nextNumber(
  tx: Tx,
  table: keyof typeof NUMBER_COLUMNS,
  prefix: string,
  pad = 0,
  where = sql`true`,
) {
  const column = sql.identifier(NUMBER_COLUMNS[table]);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${table}))`);
  const [row] = await rowsOf<{ last: number | null }>(
    sql`select max(substring(${column} from ${prefix.length + 1}::int)::int) as last
        from ${sql.identifier(table)} where ${column} ~ ${`^${prefix}[0-9]{1,9}$`} and ${where}`,
    tx,
  );
  return `${prefix}${String((row?.last ?? 0) + 1).padStart(pad, '0')}`;
}

export const uuidParam = (req: Request, name = 'id') => parse(z.uuid('Invalid id'), req.params[name]);
