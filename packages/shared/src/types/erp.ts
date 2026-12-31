import type {
  AttendanceCode,
  InspectionKind,
  InspectionStatus,
  JobStatus,
  OrderState,
  PartyKind,
  Stage,
  StageState,
} from '../constants/workflow.js';
import type { CalibrationState } from '../lib/quality.js';
import type {
  Attachment,
  BuyerOrderInput,
  CalibrationInput,
  EmployeeInput,
  InspectionInput,
  InspectionRow,
  InstrumentInput,
  JobworkInput,
  MachineInput,
  PartInput,
  PartyInput,
  ProcessInput,
  PurchaseInput,
} from '../schemas/erp.js';

export type Party = PartyInput & {
  id: string;
  code: string;
  kind: PartyKind;
  pendingPcs?: number;
  pendingKgs?: number;
};
export type Machine = MachineInput & { id: string };
export type Process = ProcessInput & { id: string };
export type Employee = Omit<EmployeeInput, 'code'> & { id: string; code: string };
export type Instrument = Omit<InstrumentInput, 'lastCalibration'> & {
  id: string;
  lastCalibrated: string | null;
  nextDue: string | null;
  calibration: CalibrationState;
};
export type Calibration = CalibrationInput & { id: string; nextDue: string | null };
export type Part = Omit<PartInput, 'instrumentChangeReason' | 'instrumentChangeDate'> & {
  id: string;
  customerName: string | null;
  supplierName: string | null;
};
export interface InstrumentChange {
  id: string;
  specGroup: string;
  parameter: string;
  previous: string;
  next: string;
  reason: string;
  changedOn: string;
  changedBy: string | null;
  createdAt: string;
}

/** Everything a form needs to fill its drop-downs. */
export interface Lookups {
  customers: Party[];
  suppliers: Party[];
  processors: Party[];
  parts: Part[];
  machines: Machine[];
  processes: Process[];
  instruments: Instrument[];
  employees: Array<Pick<Employee, 'id' | 'code' | 'name' | 'department'>>;
}

/** What our papers print about a buyer or supplier. */
export type PartyOnPaper = Pick<Party, 'name' | 'address' | 'city' | 'state' | 'pinCode' | 'gst' | 'msme' | 'mobile'>;

export interface Purchase extends Omit<PurchaseInput, 'number' | 'total' | 'lines'> {
  id: string;
  number: string;
  supplier: PartyOnPaper;
  total: number;
  closed: boolean;
  /** Orders only. */
  state: PurchaseOrderState | null;
  lines: PurchaseLine[];
  /** On an order: what suppliers billed against it. */
  bills: Array<{ id: string; number: string; date: string; item: string; qty: number | null; taxable: number }>;
}
/** How far an order has been billed. */
export type PurchaseOrderState = 'pending' | 'part' | 'billed' | 'closed';
export type PurchaseLine = PurchaseInput['lines'][number] & {
  id: string;
  taxable: number;
  /** On an order: the quantity on bills against this line. */
  billed: number;
  /** On a bill: the order it is against. */
  orderId: string | null;
  orderNo: string | null;
};
/** A line of an order with something still to be billed. */
export interface OpenOrderLine {
  id: string;
  orderNo: string;
  orderDate: string;
  item: string;
  hsn: string | null;
  qty: number | null;
  rate: number | null;
  gst: number;
  billed: number;
}
export interface PurchaseListItem {
  id: string;
  number: string;
  date: string;
  supplierName: string;
  reference: string | null;
  deliveryDate: string | null;
  items: number;
  taxable: number;
  total: number;
  state: PurchaseOrderState | null;
}

export interface BuyerOrderLine {
  id: string;
  type: BuyerOrderInput['lines'][number]['type'];
  partId: string;
  partNo: string;
  partName: string;
  buyerPartNo: string | null;
  description: string | null;
  qty: number;
  unit: BuyerOrderInput['lines'][number]['unit'];
  /** The ordered quantity in pieces, which job cards and dispatches are counted in. */
  pcs: number;
  /** On open and completed job cards. */
  planned: number;
  /** Passed by final inspection. */
  accepted: number;
  /** Dispatched against job cards, in pieces. */
  sent: number;
  /** Dispatched or invoiced, whichever is more, in pieces. */
  dispatched: number;
  /** On our sales invoices, in the unit of the line. */
  invoicedQty: number;
  hsn: string | null;
  rate: number | null;
  gst: number | null;
}
export interface BuyerOrder extends Omit<BuyerOrderInput, 'lines' | 'poNo'> {
  id: string;
  poNo: string;
  customerName: string;
  /** The buyer as printed on our sales order. */
  customer: PartyOnPaper;
  state: OrderState;
  lines: BuyerOrderLine[];
  dispatches: Dispatch[];
  jobs: JobListItem[];
  history: Array<{ id: string; action: string; by: string | null; at: string }>;
}
/** One item of one order, for the Excel register. */
export interface BuyerOrderExportLine extends BuyerOrderLine {
  orderId: string;
  invoices: string | null;
  currency: string;
  remarks: string | null;
}
export interface BuyerOrderListItem {
  id: string;
  poNo: string;
  poDate: string;
  deliveryDate: string | null;
  customerName: string;
  salesInvoiceNo: string | null;
  items: number;
  qty: number;
  planned: number;
  dispatched: number;
  state: OrderState;
}

export interface JobStage {
  stage: Stage;
  state: StageState;
  /** Short progress note, e.g. "480 of 500 passed". */
  note: string | null;
}
export interface JobListItem {
  id: string;
  jobNo: string;
  status: JobStatus;
  partId: string;
  partNo: string;
  partName: string;
  customerName: string | null;
  orderId: string | null;
  poNo: string | null;
  qty: number;
  startDate: string;
  dueDate: string | null;
  late: boolean;
  accepted: number;
  dispatched: number;
  stages: JobStage[];
  /** First stage not finished; null once everything is done. */
  current: Stage | null;
}
export interface Job extends JobListItem {
  orderLineId: string | null;
  receiptId: string | null;
  receiptNo: string | null;
  heatNo: string | null;
  route: Stage[];
  remarks: string | null;
  inspections: InspectionListItem[];
  jobwork: Jobwork[];
  dispatches: Dispatch[];
}

export interface InspectionListItem {
  id: string;
  kind: InspectionKind;
  reportNo: string;
  date: string;
  jobId: string | null;
  jobNo: string | null;
  partId: string;
  partNo: string;
  partName: string;
  heatNo: string | null;
  supplierName: string | null;
  machine: string | null;
  operator: string | null;
  shift: string | null;
  lotQty: number | null;
  acceptedQty: number | null;
  status: InspectionStatus;
  inspectedBy: string | null;
}
export interface Inspection extends Omit<InspectionInput, 'rows'> {
  rows: InspectionRow[];
  id: string;
  reportNo: string;
  jobNo: string | null;
  partNo: string;
  partName: string;
  grade: string | null;
  drawingNo: string | null;
  drawingRev: string | null;
  drawings: Attachment[];
  supplierName: string | null;
  customerName: string | null;
  poNo: string | null;
  poDate: string | null;
  machine: string | null;
  operator: string | null;
}

export interface JobworkReceipt {
  id: string;
  date: string;
  challanNo: string | null;
  pcs: number;
  kgs: number | null;
  checkedBy: string | null;
  attachments: Attachment[];
}
export interface Jobwork extends Omit<JobworkInput, 'receiptId' | 'inDate' | 'inChallanNo' | 'inPcs' | 'inKgs'> {
  id: string;
  challanNo: string;
  jobNo: string | null;
  processorName: string;
  partNo: string;
  partName: string;
  weightGrams: number | null;
  inPcs: number;
  inKgs: number;
  invoiceNo: string | null;
  enteredBy: string | null;
  receipts: JobworkReceipt[];
}

export interface Dispatch {
  id: string;
  date: string;
  jobId: string;
  jobNo: string;
  partNo: string;
  partName: string;
  customerName: string | null;
  orderId: string | null;
  poNo: string | null;
  qty: number;
  invoiceNo: string;
  vehicleNo: string | null;
  remarks: string | null;
  attachments: Attachment[];
}

export interface JobworkTotals {
  challans: number;
  outPcs: number;
  outKgs: number;
  inPcs: number;
  inKgs: number;
}
export interface JobworkSummary extends JobworkTotals {
  days: Array<{ date: string } & JobworkTotals>;
}

export interface AttendanceRow {
  employeeId: string;
  date: string;
  status: AttendanceCode | null;
  ot1: number | null;
  ot2: number | null;
  tiffin: boolean;
}
export interface RosterEmployee {
  id: string;
  code: string;
  name: string;
  department: string | null;
  shiftHours: number | null;
  cardNo: string | null;
  isActive: boolean;
  /** The employee's row in the company's attendance workbook. */
  templateRow: number | null;
}

/** The daily CNC production report: one run for each operator on a machine, in the order of the paper form. */
export interface ProductionRun {
  operator: string;
  isOt: boolean;
  machine: string;
  item: string;
  setup: string | null;
  /** Seconds for one piece on the machine, and to load and unload it. */
  cycleTime: number;
  loadingTime: number | null;
  hours: number;
  actual: number;
  /** Hours lost. */
  settingTime: number | null;
  breakdown: number | null;
  noElectricity: number | null;
  otHours: number | null;
}
export interface ProductionReport {
  id: string;
  date: string;
  generatorNote: string | null;
  noOperatorNote: string | null;
  settingNote: string | null;
  runs: ProductionRun[];
}
export interface ProductionListItem {
  id: string;
  date: string;
  runs: number;
  hours: number;
  otHours: number;
  actual: number;
  target: number;
  /** Runs under 90 %. */
  low: number;
}
/** Names typed before or kept in the masters, offered while typing. */
export interface ProductionNames {
  operators: string[];
  machines: string[];
  items: string[];
  setups: string[];
}

export interface Backup {
  name: string;
  size: number;
  createdAt: string;
  automatic: boolean;
}

export interface ErpSummary {
  openOrders: number;
  openJobs: number;
  lateJobs: number;
  readyToDispatch: number;
  jobworkPcs: number;
  jobworkKgs: number;
  invoicesPending: number;
  inspectionsToday: number;
  passRate: number | null;
  rejected30: number;
  /** Processors holding material, most pieces first. */
  processors: Array<{ id: string; name: string; pcs: number; kgs: number }>;
  /** Results of the inspection reports of the last 30 days. */
  quality: { accepted: number; deviation: number; rejected: number };
  byStage: Array<{ stage: Stage; count: number }>;
  alerts: Array<{
    kind: 'late' | 'rejected' | 'jobwork' | 'calibration' | 'invoice';
    title: string;
    detail: string;
    to: string;
  }>;
}
