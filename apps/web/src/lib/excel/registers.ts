import {
  INSPECTIONS,
  INSPECTION_KINDS,
  INSPECTION_STATUS_LABELS,
  isJobworkBack,
  type BuyerOrderExportLine,
  type BuyerOrderListItem,
  type Dispatch,
  type Employee,
  type InspectionKind,
  type InspectionListItem,
  type Instrument,
  type JobListItem,
  type Jobwork,
  type Machine,
  type Part,
  type Party,
  type PartyKind,
  type PermissionKey,
  type Process,
  type ProductionListItem,
  type PurchaseKind,
  type PurchaseListItem,
  type SpecRow,
} from '@abvigor/shared';
import { api } from '../api';
import { JOB_BADGE, ORDER_BADGE, ORDER_STATE_BADGE } from '../erp';
import { shopToday } from '../format';
import { exportTables, type CellValue, type TableSheet } from './table';

type Query = Record<string, string>;
export interface Register {
  title: string;
  permission: PermissionKey;
  load: (query: Query) => Promise<TableSheet>;
}

/** Every page of a list, so an export is never cut short. */
async function everything<T>(path: string, query: Query): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await api.get<T[]>(path, { ...query, page, pageSize: 500 });
    all.push(...data);
    if (!data.length || all.length >= ((meta as { total?: number } | undefined)?.total ?? 0)) return all;
  }
}

function register<T>(
  title: string,
  permission: PermissionKey,
  path: string,
  columns: Array<[string, (row: T) => CellValue]>,
  fixed: Query = {},
): Register {
  return {
    title,
    permission,
    load: async (query) => ({
      name: title,
      head: columns.map(([label]) => label),
      rows: (await everything<T>(path, { ...query, ...fixed })).map((row) => columns.map(([, value]) => value(row))),
    }),
  };
}

const status = (r: { isActive: boolean }) => (r.isActive ? 'Active' : 'Inactive');
const specs = (rows: SpecRow[]) =>
  rows
    .map((r) =>
      [r.parameter, r.spec, r.min === null ? '' : `(${r.min} to ${r.max})`, r.instrument && `[${r.instrument}]`]
        .filter(Boolean)
        .join(' '),
    )
    .join('; ');

/** Buyers and suppliers have a short form; the rest of the columns belong to processors. */
const parties = (kind: PartyKind, title: string) => {
  const more = (...columns: Array<[string, (p: Party) => CellValue]>) => (kind === 'processor' ? columns : []);
  return register<Party>(
    title,
    'masters.view',
    '/masters/parties',
    [
      ['Code', (p) => p.code],
      ['Name', (p) => p.name],
      ...more(['Firm / company', (p) => p.companyName]),
      ['Contact person', (p) => p.contactPerson],
      ['Mobile', (p) => p.mobile],
      ...more(['Alternate mobile', (p) => p.altMobile]),
      ['Email', (p) => p.email],
      ['GST', (p) => p.gst],
      ...more(['PAN', (p) => p.pan]),
      ['Address', (p) => p.address],
      ['City', (p) => p.city],
      ['State', (p) => p.state],
      ...more(
        ['PIN code', (p) => p.pinCode],
        ['Work done', (p) => p.category],
        ['Pending pcs', (p) => p.pendingPcs],
        ['Pending kg', (p) => p.pendingKgs],
        ['Status', status],
        ['Remarks', (p) => p.remarks],
      ),
    ],
    { kind },
  );
};

const inspections = (kind: InspectionKind) =>
  register<InspectionListItem>(
    `${INSPECTIONS[kind].short} QC`,
    'quality.view',
    '/inspections',
    [
      ['Report no.', (r) => r.reportNo],
      ['Date', (r) => r.date],
      ['Job card', (r) => r.jobNo],
      ['Part no.', (r) => r.partNo],
      ['Part name', (r) => r.partName],
      ['Supplier', (r) => r.supplierName],
      ['Heat no.', (r) => r.heatNo],
      ['Machine', (r) => r.machine],
      ['Operator', (r) => r.operator],
      ['Shift', (r) => r.shift],
      ['Lot quantity', (r) => r.lotQty],
      ['Accepted quantity', (r) => r.acceptedQty],
      ['Result', (r) => INSPECTION_STATUS_LABELS[r.status]],
      ['Inspected by', (r) => r.inspectedBy],
    ],
    { kind },
  );

/** One row for each ordered item, with its order repeated, so it can be filtered in Excel. */
const orders: Register = {
  title: 'Buyer orders',
  permission: 'orders.view',
  load: async (query) => {
    const [list, lines] = await Promise.all([
      everything<BuyerOrderListItem>('/orders', query),
      api.get<BuyerOrderExportLine[]>('/orders/lines'),
    ]);
    return {
      name: 'Buyer orders',
      head: [
        'Buyer PO',
        'PO date',
        'Delivery',
        'Buyer',
        'Status',
        'Line type',
        'Part no.',
        'Part name',
        'Buyer’s part no.',
        'Description',
        'Ordered',
        'Unit',
        'HSN/SAC',
        'Rate',
        'GST %',
        'Ordered pcs',
        'Invoiced',
        'Balance',
        'Sales invoices',
        'Currency',
        'Remarks',
      ],
      rows: list.flatMap((o) =>
        lines.data
          .filter((l) => l.orderId === o.id)
          .map((l): CellValue[] => [
            o.poNo,
            o.poDate,
            o.deliveryDate,
            o.customerName,
            ORDER_BADGE[o.state][1],
            l.type === 'ITEM' ? 'Item' : 'Sub-item',
            l.partNo,
            l.partName,
            l.buyerPartNo,
            l.description,
            l.qty,
            l.unit,
            l.hsn,
            l.rate,
            l.gst,
            l.pcs,
            l.invoicedQty,
            Number((l.qty - l.invoicedQty).toFixed(3)),
            l.invoices,
            l.currency,
            l.remarks,
          ]),
      ),
    };
  },
};

const purchases = (kind: PurchaseKind, title: string) =>
  register<PurchaseListItem>(
    title,
    'purchases.view',
    '/purchases',
    [
      [kind === 'order' ? 'Order no.' : 'Bill no.', (p) => p.number],
      ['Date', (p) => p.date],
      ['Supplier', (p) => p.supplierName],
      ['Reference', (p) => p.reference],
      ...(kind === 'order'
        ? ([['Delivery', (p) => p.deliveryDate]] as Array<[string, (p: PurchaseListItem) => CellValue]>)
        : []),
      ['Items', (p) => p.items],
      ['Taxable', (p) => p.taxable],
      ['Grand total', (p) => p.total],
      ...(kind === 'order'
        ? ([['Status', (p) => p.state && ORDER_STATE_BADGE[p.state][1]]] as Array<
            [string, (p: PurchaseListItem) => CellValue]
          >)
        : []),
    ],
    { kind },
  );

export const REGISTERS = {
  orders,
  supplierOrders: purchases('order', 'Supplier purchase orders'),
  purchaseBills: purchases('bill', 'Purchase bills'),
  jobs: register<JobListItem>('Job cards', 'jobs.view', '/jobs', [
    ['Job card', (j) => j.jobNo],
    ['Buyer', (j) => j.customerName],
    ['PO', (j) => j.poNo],
    ['Part no.', (j) => j.partNo],
    ['Part name', (j) => j.partName],
    ['Quantity', (j) => j.qty],
    ['Start', (j) => j.startDate],
    ['Due', (j) => j.dueDate],
    ['Passed final QC', (j) => j.accepted],
    ['Dispatched', (j) => j.dispatched],
    ['Status', (j) => JOB_BADGE[j.status][1]],
  ]),
  ...(Object.fromEntries(INSPECTION_KINDS.map((k) => [k, inspections(k)])) as Record<InspectionKind, Register>),
  jobwork: register<Jobwork>('Jobwork', 'jobwork.view', '/jobwork', [
    ['Out date', (w) => w.outDate],
    ['Outward challan', (w) => w.challanNo],
    ['Processor', (w) => w.processorName],
    ['Process', (w) => w.process],
    ['Job card', (w) => w.jobNo],
    ['Part no.', (w) => w.partNo],
    ['Part name', (w) => w.partName],
    ['Out pcs', (w) => w.outPcs],
    ['Out kg', (w) => w.outKgs],
    ['Packing', (w) => w.packing],
    ['Expected back', (w) => w.dueDate],
    ['In date', (w) => w.receipts.at(-1)?.date],
    ['Inward challans', (w) => w.receipts.flatMap((r) => r.challanNo ?? []).join(', ')],
    ['In pcs', (w) => w.inPcs],
    ['In kg', (w) => w.inKgs],
    ['Pending pcs', (w) => w.outPcs - w.inPcs],
    ['Pending kg', (w) => (isJobworkBack(w) ? 0 : Math.max(Number(((w.outKgs ?? 0) - w.inKgs).toFixed(3)), 0))],
    ['Invoice received', (w) => (w.invoiceReceived ? 'YES' : 'NO')],
    ['Invoice no.', (w) => w.invoiceNo],
    ['Checked by', (w) => w.receipts.at(-1)?.checkedBy ?? w.checkedBy],
    ['Entered by', (w) => w.enteredBy],
    ['Remarks', (w) => w.remarks],
  ]),
  dispatch: register<Dispatch>('Dispatch', 'dispatch.view', '/dispatches', [
    ['Date', (d) => d.date],
    ['Sales invoice', (d) => d.invoiceNo],
    ['Buyer', (d) => d.customerName],
    ['PO', (d) => d.poNo],
    ['Job card', (d) => d.jobNo],
    ['Part no.', (d) => d.partNo],
    ['Part name', (d) => d.partName],
    ['Quantity', (d) => d.qty],
    ['Vehicle', (d) => d.vehicleNo],
    ['Remarks', (d) => d.remarks],
  ]),
  parts: register<Part>('Parts', 'masters.view', '/masters/parts', [
    ['Part no.', (p) => p.partNo],
    ['Part name', (p) => p.name],
    ['Material grade', (p) => p.grade],
    ['Material specification', (p) => p.spec],
    ['Buyer', (p) => p.customerName],
    ['Buyer’s part no.', (p) => p.customerPartNo],
    ['Supplier', (p) => p.supplierName],
    ['Drawing no.', (p) => p.drawingNo],
    ['Revision', (p) => p.drawingRev],
    ['Weight per piece (g)', (p) => p.weightGrams],
    ['Unit', (p) => p.uom],
    ['Reorder level', (p) => p.reorderLevel],
    ['Minimum stock', (p) => p.minStock],
    ['Maximum stock', (p) => p.maxStock],
    ['Standard cost', (p) => p.standardCost],
    ['Storage location', (p) => p.storageLocation],
    ['Jobwork processes', (p) => p.processes.join(', ')],
    ['Setup specifications', (p) => specs(p.setupSpecs)],
    ['Final specifications', (p) => specs(p.finalSpecs)],
    ['Status', status],
  ]),
  buyers: parties('customer', 'Buyers'),
  suppliers: parties('supplier', 'Suppliers'),
  processors: parties('processor', 'Processors'),
  processes: register<Process>('Processes', 'masters.view', '/masters/processes', [
    ['Process', (p) => p.name],
    ['Category', (p) => p.category],
    ['Description', (p) => p.description],
    ['Order in lists', (p) => p.sequence],
    ['Status', status],
  ]),
  machines: register<Machine>('Machines', 'masters.view', '/masters/machines', [
    ['Machine no.', (m) => m.number],
    ['Machine name', (m) => m.name],
    ['Type', (m) => m.type],
    ['Location', (m) => m.location],
    ['Status', status],
    ['Remarks', (m) => m.remarks],
  ]),
  instruments: register<Instrument>('Instruments', 'masters.view', '/masters/instruments', [
    ['Instrument ID', (i) => i.code],
    ['Name', (i) => i.name],
    ['Category', (i) => i.type],
    ['Serial no.', (i) => i.serialNo],
    ['Make', (i) => i.manufacturer],
    ['Model', (i) => i.model],
    ['Range', (i) => i.range],
    ['Least count', (i) => i.leastCount],
    ['Gauge type', (i) => i.gaugeType],
    ['Thread specification', (i) => i.threadSpec],
    ['Gauge identification no.', (i) => i.gaugeIdNo],
    ['Location', (i) => i.location],
    ['Custodian', (i) => i.custodian],
    ['Calibrate every', (i) => (i.cycle ? `${i.cycle} ${i.cycleUnit}` : '')],
    ['Last calibrated', (i) => i.lastCalibrated],
    ['Next due', (i) => i.nextDue],
    ['Status', (i) => ({ active: 'Active', under_repair: 'Under repair', inactive: 'Inactive' })[i.status]],
    ['Remarks', (i) => i.remarks],
  ]),
  production: register<ProductionListItem>('Production reports', 'production.view', '/production', [
    ['Date', (p) => p.date],
    ['Machine runs', (p) => p.runs],
    ['Machine hours', (p) => p.hours],
    ['OT hours', (p) => p.otHours],
    ['Actual production', (p) => p.actual],
    ['100% production', (p) => Math.round(p.target)],
    ['Production %', (p) => Number(((100 * p.actual) / p.target).toFixed(2))],
    ['Runs under 90%', (p) => p.low],
  ]),
  employees: register<Employee>('Employees', 'people.view', '/masters/employees', [
    ['Code', (e) => e.code],
    ['Name', (e) => e.name],
    ['Department', (e) => e.department],
    ['Designation', (e) => e.designation],
    ['Mobile', (e) => e.mobile],
    ['Email', (e) => e.email],
    ['Joined', (e) => e.joinDate],
    ['Shift', (e) => e.shift],
    ['Status', status],
    ['Remarks', (e) => e.remarks],
  ]),
} satisfies Record<string, Register>;
export type RegisterKey = keyof typeof REGISTERS;

/** The rows a list shows with its search and filters, on all its pages. */
export async function exportRegister(key: RegisterKey, query: Query): Promise<void> {
  const sheet = await REGISTERS[key].load(query);
  if (!sheet.rows.length) throw new Error('There is nothing to export');
  await exportTables(`${sheet.name} ${shopToday()}.xlsx`, [sheet]);
}

/** One workbook with every register the user may see. */
export async function exportAll(can: (permission: PermissionKey) => boolean): Promise<void> {
  const sheets: TableSheet[] = [];
  for (const r of Object.values(REGISTERS))
    if (can(r.permission)) sheets.push(await r.load({ includeInactive: 'true' }));
  await exportTables(`AB Vigor ERP ${shopToday()}.xlsx`, sheets);
}
