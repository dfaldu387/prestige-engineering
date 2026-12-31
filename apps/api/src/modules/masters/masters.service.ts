import type { Request } from 'express';
import { eq, sql, type SQL } from 'drizzle-orm';
import {
  calibrationState,
  nextCalibration,
  type Calibration,
  type CalibrationInput,
  type Employee,
  type EmployeeInput,
  type ErpListQuery,
  type Instrument,
  type InstrumentChange,
  type InstrumentInput,
  type Lookups,
  type Machine,
  type MachineInput,
  type Part,
  type PartInput,
  type Party,
  type PartyInput,
  type PartyKind,
  type PartyQuery,
  type Process,
  type ProcessInput,
  type SpecRow,
} from '@abvigor/shared';
import { db, type Tx } from '../../database/db.js';
import {
  calibrations,
  employees,
  instrumentChanges,
  instruments,
  machines,
  parties,
  parts,
  processes,
} from '../../database/schema.js';
import { errors } from '../../utils/errors.js';
import {
  SHOP_TODAY,
  fieldError,
  matches,
  natural,
  nextNumber,
  refuseFutureDate,
  rowsOf,
  shopToday,
  sortOrder,
  type SortColumns,
} from '../../utils/query.js';
import { change } from '../../utils/record.js';
import { OUTSIDE } from '../jobwork/jobwork.query.js';
import { paginationMeta } from '../../utils/response.js';

const page = (q: ErpListQuery) => sql`limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`;

/** One page of a hand-written select, with the total. */
async function paged<T>(select: SQL, columns: SortColumns, usual: SQL, q: ErpListQuery) {
  const rows = await rowsOf<T & { total: number }>(
    sql`select x.*, (count(*) over ())::int as total from (${select}) x order by ${sortOrder(q, columns, usual)} ${page(q)}`,
  );
  const items = rows.map(({ total: _total, ...row }) => row as unknown as T);
  return { items, meta: paginationMeta(q.page, q.pageSize, rows[0]?.total ?? 0) };
}

/* Sortable columns of each list, under the names its table uses. */
const PARTY_SORT: SortColumns = {
  name: natural(sql`name`),
  contact: natural(sql`"contactPerson"`),
  email: sql`lower(email)`,
  gst: sql`gst`,
  city: natural(sql`nullif(concat_ws(', ', city, state), '')`),
  category: natural(sql`category`),
  balance: sql`"pendingPcs"`,
};
const MACHINE_SORT: SortColumns = {
  number: natural(sql`number`),
  type: natural(sql`type`),
  location: natural(sql`location`),
};
const PROCESS_SORT: SortColumns = {
  name: natural(sql`name`),
  category: natural(sql`category`),
  sequence: sql`sequence`,
};
const EMPLOYEE_SORT: SortColumns = {
  name: natural(sql`name`),
  department: natural(sql`department`),
  mobile: sql`mobile`,
  shift: natural(sql`shift`),
  joined: sql`"joinDate"`,
};
const INSTRUMENT_SORT: SortColumns = {
  code: natural(sql`code`),
  type: natural(sql`type`),
  location: natural(sql`coalesce(custodian, location)`),
  last: sql`"lastCalibrated"`,
  due: sql`"nextDue"`,
  // Overdue first, then due soon, in calibration, never calibrated, under repair and inactive.
  state: sql`case status when 'inactive' then 6 when 'under_repair' then 5 else
    case when "nextDue" is null then 4 when "nextDue"::date < ${SHOP_TODAY} then 1
         when "nextDue"::date <= ${SHOP_TODAY} + 30 then 2 else 3 end end`,
};
const PART_SORT: SortColumns = {
  part: natural(sql`"partNo"`),
  buyer: natural(sql`"customerName"`),
  grade: natural(sql`grade`),
  weight: sql`"weightGrams"`,
  specs: sql`jsonb_array_length("setupSpecs") + jsonb_array_length("finalSpecs")`,
};

const PARTY = sql`p.id, p.kind, p.code, p.name, p.company_name as "companyName", p.contact_person as "contactPerson",
  p.mobile, p.alt_mobile as "altMobile", p.email, p.gst, p.pan, p.address, p.city, p.state, p.pin_code as "pinCode", p.msme,
  p.category, p.remarks, p.is_active as "isActive"`;
const MACHINE = sql`id, number, name, type, location, remarks, is_active as "isActive"`;
const PROCESS = sql`id, name, category, description, sequence, is_active as "isActive"`;
const EMPLOYEE = sql`id, code, name, department, designation, mobile, email, join_date::text as "joinDate", shift,
  shift_hours::float8 as "shiftHours", card_no as "cardNo", remarks,
  is_active as "isActive"`;
const INSTRUMENT = sql`id, code, name, type, serial_no as "serialNo", manufacturer, model, range, least_count as "leastCount",
  location, custodian, cycle, cycle_unit as "cycleUnit", gauge_type as "gaugeType", thread_spec as "threadSpec", gauge_id_no as "gaugeIdNo", remarks,
  status, last_calibrated::text as "lastCalibrated", next_due::text as "nextDue"`;
const PART = sql`t.id, t.part_no as "partNo", t.name, t.grade, t.spec, t.customer_id as "customerId",
  t.supplier_id as "supplierId", t.customer_part_no as "customerPartNo", t.drawing_no as "drawingNo",
  t.drawing_rev as "drawingRev", t.weight_grams::float8 as "weightGrams", t.uom, t.reorder_level::float8 as "reorderLevel",
  t.min_stock::float8 as "minStock", t.max_stock::float8 as "maxStock", t.standard_cost::float8 as "standardCost",
  t.storage_location as "storageLocation", t.route, t.processes, t.setup_specs as "setupSpecs",
  t.final_specs as "finalSpecs", t.drawings, t.dimensions, t.is_active as "isActive", c.name as "customerName", s.name as "supplierName"`;
const PART_FROM = sql`from parts t left join parties c on c.id = t.customer_id left join parties s on s.id = t.supplier_id`;

const PARTY_PREFIX: Record<PartyKind, string> = { customer: 'BUY-', supplier: 'SUP-', processor: 'PRC-' };
const withCalibration = (today: string) => (i: Omit<Instrument, 'calibration'>) => ({
  ...i,
  calibration: calibrationState(i.nextDue, today),
});

async function calibrate(row: typeof instruments.$inferSelect, input: CalibrationInput, tx: Tx) {
  // A failed instrument gets no new due date, so it shows as untracked until it passes again.
  const nextDue = row.cycle && input.result !== 'FAIL' ? nextCalibration(input.date, row.cycle, row.cycleUnit) : null;
  await tx.insert(calibrations).values({ ...input, instrumentId: row.id, nextDue });
  if (!row.lastCalibrated || input.date >= row.lastCalibrated)
    await tx
      .update(instruments)
      .set({ lastCalibrated: input.date, nextDue, updatedAt: new Date() })
      .where(eq(instruments.id, row.id));
}

export const mastersService = {
  async lookups(): Promise<Lookups> {
    const today = await shopToday();
    const [all, part, machine, process, instrument, employee] = await Promise.all([
      rowsOf<Party>(sql`select ${PARTY} from parties p where p.is_active order by lower(p.name)`),
      rowsOf<Part>(sql`select ${PART} ${PART_FROM} where t.is_active order by t.part_no`),
      rowsOf<Machine>(sql`select ${MACHINE} from machines where is_active order by number`),
      rowsOf<Process>(sql`select ${PROCESS} from processes where is_active order by sequence, name`),
      rowsOf<Instrument>(sql`select ${INSTRUMENT} from instruments where status = 'active' order by code`),
      rowsOf<Employee>(sql`select id, code, name, department from employees where is_active order by lower(name)`),
    ]);
    const kind = (k: PartyKind) => all.filter((p) => p.kind === k);
    return {
      customers: kind('customer'),
      suppliers: kind('supplier'),
      processors: kind('processor'),
      parts: part,
      machines: machine,
      processes: process,
      instruments: instrument.map(withCalibration(today)),
      employees: employee,
    };
  },

  /* parties ------------------------------------------------------------------ */
  listParties(kind: PartyKind, q: PartyQuery) {
    // Processors carry their open balance, the figure the old register was checked for most.
    return paged<Party>(
      sql`select ${PARTY}, coalesce(b.pcs, 0)::int as "pendingPcs", coalesce(b.kgs, 0)::float8 as "pendingKgs"
          from parties p
          left join (
            select w.processor_id, sum(w.out_pcs - coalesce(r.pcs, 0)) as pcs,
                   sum(greatest(coalesce(w.out_kgs, 0) - coalesce(r.kgs, 0), 0)) as kgs
            from jobwork w
            left join (select jobwork_id, sum(pcs) as pcs, sum(kgs) as kgs from jobwork_receipts group by 1) r
              on r.jobwork_id = w.id
            where ${OUTSIDE}
            group by 1
          ) b on b.processor_id = p.id
          where p.kind = ${kind} and (${q.includeInactive} or p.is_active)
            and ${matches(q.search, sql`p.name`, sql`p.code`, sql`p.company_name`, sql`p.gst`, sql`p.mobile`, sql`p.city`, sql`p.category`)}
            and ${q.city ? sql`lower(p.city) = lower(${q.city})` : sql`true`}
            and ${q.category ? sql`lower(p.category) = lower(${q.category})` : sql`true`}`,
      PARTY_SORT,
      sql`"isActive" desc, lower(name)`,
      q,
    );
  },
  saveParty(kind: PartyKind, id: string | null, input: PartyInput, req: Request) {
    return change(
      req,
      `party.${id ? 'updated' : 'created'}`,
      { duplicate: 'That name, or that GST number at the same address, is already in the list' },
      async (tx) => {
        const [row] = id
          ? await tx
              .update(parties)
              .set({ ...input, updatedAt: new Date() })
              .where(sql`${parties.id} = ${id} and ${parties.kind} = ${kind}`)
              .returning()
          : await tx
              .insert(parties)
              .values({ ...input, kind, code: await nextNumber(tx, 'parties', PARTY_PREFIX[kind], 4) })
              .returning();
        if (!row) throw errors.notFound('Record');
        return { id: row.id, ref: row.name, result: { id: row.id, code: row.code, name: row.name } };
      },
    );
  },

  /* machines, processes, employees ------------------------------------------- */
  listMachines: (q: ErpListQuery) =>
    paged<Machine>(
      sql`select ${MACHINE} from machines where (${q.includeInactive} or is_active)
          and ${matches(q.search, sql`number`, sql`name`, sql`type`, sql`location`)}`,
      MACHINE_SORT,
      sql`"isActive" desc, number`,
      q,
    ),
  listProcesses: (q: ErpListQuery) =>
    paged<Process>(
      sql`select ${PROCESS} from processes where (${q.includeInactive} or is_active)
          and ${matches(q.search, sql`name`, sql`category`)}`,
      PROCESS_SORT,
      sql`"isActive" desc, sequence, name`,
      q,
    ),
  listEmployees: (q: ErpListQuery) =>
    paged<Employee>(
      sql`select ${EMPLOYEE} from employees where (${q.includeInactive} or is_active)
          and ${matches(q.search, sql`code`, sql`name`, sql`department`, sql`designation`, sql`mobile`)}`,
      EMPLOYEE_SORT,
      sql`"isActive" desc, lower(name)`,
      q,
    ),
  saveMachine: (id: string | null, input: MachineInput, req: Request) =>
    change(
      req,
      `machine.${id ? 'updated' : 'created'}`,
      { duplicate: 'That machine number already exists' },
      async (tx) => {
        const [row] = id
          ? await tx
              .update(machines)
              .set({ ...input, updatedAt: new Date() })
              .where(eq(machines.id, id))
              .returning()
          : await tx.insert(machines).values(input).returning();
        if (!row) throw errors.notFound('Machine');
        return { id: row.id, ref: row.number, result: { id: row.id } };
      },
    ),
  saveProcess: (id: string | null, input: ProcessInput, req: Request) =>
    change(req, `process.${id ? 'updated' : 'created'}`, { duplicate: 'That process already exists' }, async (tx) => {
      const [row] = id
        ? await tx
            .update(processes)
            .set({ ...input, updatedAt: new Date() })
            .where(eq(processes.id, id))
            .returning()
        : await tx.insert(processes).values(input).returning();
      if (!row) throw errors.notFound('Process');
      return { id: row.id, ref: row.name, result: { id: row.id } };
    }),
  saveEmployee: (id: string | null, input: EmployeeInput, req: Request) =>
    change(
      req,
      `employee.${id ? 'updated' : 'created'}`,
      { duplicate: 'That employee code is already in use' },
      async (tx) => {
        const { code, ...rest } = input;
        const [row] = id
          ? await tx
              .update(employees)
              .set({ ...rest, ...(code ? { code } : {}), updatedAt: new Date() })
              .where(eq(employees.id, id))
              .returning()
          : await tx
              .insert(employees)
              .values({ ...rest, code: code ?? (await nextNumber(tx, 'employees', 'EMP-', 4)) })
              .returning();
        if (!row) throw errors.notFound('Employee');
        return { id: row.id, ref: row.name, result: { id: row.id } };
      },
    ),

  /* instruments -------------------------------------------------------------- */
  async listInstruments(q: ErpListQuery) {
    const today = await shopToday();
    const { items, meta } = await paged<Omit<Instrument, 'calibration'>>(
      sql`select ${INSTRUMENT} from instruments where (${q.includeInactive} or status <> 'inactive')
          and ${matches(q.search, sql`code`, sql`name`, sql`type`, sql`serial_no`, sql`manufacturer`, sql`gauge_id_no`)}`,
      INSTRUMENT_SORT,
      sql`"nextDue" nulls last, code`,
      q,
    );
    return { items: items.map(withCalibration(today)), meta };
  },
  calibrations: (instrumentId: string) =>
    rowsOf<Calibration>(
      sql`select id, date::text as date, lab, certificate_no as "certificateNo", result, next_due::text as "nextDue",
            received_by as "receivedBy", notes
          from calibrations where instrument_id = ${instrumentId} order by date desc, created_at desc`,
    ),
  saveInstrument: (id: string | null, { lastCalibration, ...input }: InstrumentInput, req: Request) =>
    change(
      req,
      `instrument.${id ? 'updated' : 'created'}`,
      { duplicate: 'That instrument ID already exists' },
      async (tx) => {
        const [old] = id ? await tx.select().from(instruments).where(eq(instruments.id, id)).for('update') : [];
        if (id && !old) throw errors.notFound('Instrument');
        // A changed cycle moves the due date of the calibration already on record.
        const nextDue =
          old?.lastCalibrated && input.cycle
            ? nextCalibration(old.lastCalibrated, input.cycle, input.cycleUnit)
            : (old?.nextDue ?? null);
        const [row] = id
          ? await tx
              .update(instruments)
              .set({ ...input, nextDue, updatedAt: new Date() })
              .where(eq(instruments.id, id))
              .returning()
          : await tx.insert(instruments).values(input).returning();
        if (lastCalibration) {
          await refuseFutureDate(lastCalibration.date, 'lastCalibration.date', 'The calibration date', tx);
          await calibrate(row!, lastCalibration, tx);
        }
        return { id: row!.id, ref: row!.code, result: { id: row!.id } };
      },
    ),
  addCalibration: (id: string, input: CalibrationInput, req: Request) =>
    change(req, 'instrument.calibrated', {}, async (tx) => {
      await refuseFutureDate(input.date, 'date', 'The calibration date', tx);
      const [row] = await tx.select().from(instruments).where(eq(instruments.id, id)).for('update');
      if (!row) throw errors.notFound('Instrument');
      await calibrate(row, input, tx);
      return { id, ref: row.code, result: { id } };
    }),

  /* parts -------------------------------------------------------------------- */
  listParts: (q: ErpListQuery) =>
    paged<Part>(
      sql`select ${PART} ${PART_FROM} where (${q.includeInactive} or t.is_active)
          and ${matches(q.search, sql`t.part_no`, sql`t.name`, sql`t.grade`, sql`t.customer_part_no`, sql`t.drawing_no`, sql`c.name`)}`,
      PART_SORT,
      sql`"isActive" desc, "partNo"`,
      q,
    ),
  async getPart(id: string): Promise<Part & { instrumentChanges: InstrumentChange[] }> {
    const [part] = await rowsOf<Part>(sql`select ${PART} ${PART_FROM} where t.id = ${id}`);
    if (!part) throw errors.notFound('Part');
    const changes = await rowsOf<InstrumentChange>(
      sql`select i.id, i.spec_group as "specGroup", i.parameter, i.previous, i.next, i.reason, i.changed_on::text as "changedOn",
            a.full_name as "changedBy", i.created_at::text as "createdAt"
          from instrument_changes i left join admins a on a.id = i.changed_by
          where i.part_id = ${id} order by i.changed_on desc, i.created_at desc`,
    );
    return { ...part, instrumentChanges: changes };
  },
  savePart: (id: string | null, input: PartInput, req: Request) =>
    change(
      req,
      `part.${id ? 'updated' : 'created'}`,
      { duplicate: 'That part number already exists', inUse: 'The chosen buyer or supplier no longer exists' },
      async (tx) => {
        const { instrumentChangeReason: reason, instrumentChangeDate: on, ...values } = input;
        if (!id) {
          const [row] = await tx.insert(parts).values(values).returning();
          return { id: row!.id, ref: row!.partNo, result: { id: row!.id } };
        }
        const [old] = await tx.select().from(parts).where(eq(parts.id, id)).for('update');
        if (!old) throw errors.notFound('Part');
        const swaps = [
          ...replacedInstruments('Setup QC', old.setupSpecs, input.setupSpecs),
          ...replacedInstruments('Final QC', old.finalSpecs, input.finalSpecs),
        ];
        if (swaps.length && !reason)
          throw fieldError(
            'instrumentChangeReason',
            `Give a reason for replacing the instrument of ${swaps.map((s) => s.parameter).join(', ')}`,
          );
        if (swaps.length && on) await refuseFutureDate(on, 'instrumentChangeDate', 'The change date', tx);
        const changedOn = on ?? (await shopToday(tx));
        await tx
          .update(parts)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(parts.id, id));
        if (swaps.length)
          await tx
            .insert(instrumentChanges)
            .values(swaps.map((s) => ({ ...s, partId: id, reason: reason!, changedOn, changedBy: req.auth!.adminId })));
        return { id, ref: values.partNo, result: { id } };
      },
    ),

  /** Deletes a master record that nothing refers to; used ones are refused and should be made inactive. */
  async remove(
    table: 'parties' | 'machines' | 'processes' | 'instruments' | 'employees' | 'parts',
    id: string,
    req: Request,
  ) {
    // Buyers and suppliers have no status on their form, so they are not told to use it.
    const [party] = table === 'parties' ? await db.select().from(parties).where(eq(parties.id, id)) : [];
    const inUse =
      party && party.kind !== 'processor'
        ? 'This record is already used, so it cannot be deleted.'
        : 'This record is already used. Mark it inactive instead.';
    return change(req, 'master.deleted', { inUse }, async (tx) => {
      const name = table === 'parts' ? sql`part_no` : sql`name`;
      const [row] = await rowsOf<{ ref: string }>(
        sql`delete from ${sql.identifier(table)} where id = ${id} returning ${name} as ref`,
        tx,
      );
      if (!row) throw errors.notFound('Record');
      return { id, ref: row.ref, result: { deleted: true } };
    });
  },
};

function replacedInstruments(specGroup: string, before: SpecRow[], after: SpecRow[]) {
  const key = (r: SpecRow) => r.parameter.trim().toLowerCase();
  return after.flatMap((row) => {
    const old = before.find((b) => key(b) === key(row));
    if (!old?.instrumentId || old.instrumentId === row.instrumentId) return [];
    return [{ specGroup, parameter: row.parameter, previous: old.instrument ?? '—', next: row.instrument ?? 'None' }];
  });
}
