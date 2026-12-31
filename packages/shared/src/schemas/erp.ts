import { COMPANY_KEYS, lineTaxable } from '../lib/documents.js';
import { MAX_PRODUCTION_RUNS } from '../lib/production.js';
import { unreadable } from '../lib/quality.js';
import { z } from 'zod';
import {
  ATTENDANCE_CODES,
  CALIBRATION_RESULTS,
  CURRENCIES,
  DIMENSION_STAGES,
  DIMENSION_UNITS,
  INSPECTION_KINDS,
  INSPECTION_STATUSES,
  INSTRUMENT_STATUSES,
  JOB_STATUSES,
  ORDER_LINE_TYPES,
  ORDER_STATES,
  PURCHASE_KINDS,
  STAGES,
  UNITS,
  WHOLE_UNITS,
  normaliseRoute,
} from '../constants/workflow.js';
import { pageQuerySchema } from './admin.js';
import {
  blankToNull,
  dateField,
  documentNo,
  optionalDate,
  optionalId,
  optionalWeight,
  requiredInt,
  requiredText,
} from './fields.js';

/** Optional text: blank or missing becomes null. */
const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim() || null : (v ?? null)), z.string().max(max).nullable());
const optNumber = z.preprocess(blankToNull, z.coerce.number().min(-999_999).max(999_999_999).nullable());
/** Money and rates: never negative, blank when not known. */
const optMoney = z.preprocess(blankToNull, z.coerce.number().min(0, 'Cannot be negative').max(999_999_999).nullable());
const gstRate = z.coerce.number().min(0, 'Cannot be negative').max(100, 'GST is a percentage');
const optHsn = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim() || null : (v ?? null)),
  z
    .string()
    .regex(/^\d{4,8}$/, 'HSN/SAC is 4 to 8 digits')
    .nullable(),
);
const optCount = z.preprocess(blankToNull, z.coerce.number().int().min(0).max(9_999_999).nullable());
const optEmail = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim() || null : (v ?? null)),
  z.email('Enter a valid email address').max(254).nullable(),
);
const pick = (label: string) => z.uuid({ error: `Select ${label}` });

/* ---------------------------------- files ---------------------------------- */
export const attachmentSchema = z.object({ id: z.uuid(), name: z.string().max(200) });
export type Attachment = z.infer<typeof attachmentSchema>;
const attachments = z.array(attachmentSchema).max(20).default([]);

/* --------------------------------- masters --------------------------------- */
export const partySchema = z.object({
  name: requiredText('Name', 160),
  companyName: optText(160),
  contactPerson: optText(120),
  mobile: optText(20),
  altMobile: optText(20),
  email: optEmail,
  gst: optText(15).transform((v) => v?.toUpperCase() ?? null),
  pan: optText(10).transform((v) => v?.toUpperCase() ?? null),
  address: optText(500),
  city: optText(80),
  state: optText(80),
  pinCode: optText(10),
  msme: optText(30),
  category: optText(80),
  remarks: optText(1000),
  isActive: z.coerce.boolean().default(true),
});
export type PartyInput = z.infer<typeof partySchema>;

export const machineSchema = z.object({
  number: requiredText('Machine number', 40),
  name: requiredText('Machine name', 120),
  type: optText(80),
  location: optText(80),
  remarks: optText(500),
  isActive: z.coerce.boolean().default(true),
});
export type MachineInput = z.infer<typeof machineSchema>;

export const processSchema = z.object({
  name: requiredText('Process name', 80),
  category: optText(80),
  description: optText(500),
  sequence: z.preprocess((v) => blankToNull(v) ?? 0, z.coerce.number().int().min(0).max(9999)),
  isActive: z.coerce.boolean().default(true),
});
export type ProcessInput = z.infer<typeof processSchema>;

export const calibrationSchema = z.object({
  date: dateField,
  lab: requiredText('Calibration lab', 120),
  certificateNo: requiredText('Certificate number', 80),
  result: z.enum(CALIBRATION_RESULTS),
  receivedBy: optText(120),
  notes: optText(500),
});
export type CalibrationInput = z.infer<typeof calibrationSchema>;

export const instrumentSchema = z
  .object({
    code: requiredText('Instrument ID', 40),
    name: requiredText('Instrument name', 120),
    type: requiredText('Category', 40),
    serialNo: optText(80),
    manufacturer: optText(120),
    model: optText(80),
    range: optText(80),
    leastCount: optText(40),
    location: optText(80),
    custodian: optText(120),
    cycle: z.preprocess(blankToNull, z.coerce.number().int().min(1, 'Must be at least 1').max(3650).nullable()),
    cycleUnit: z.enum(['Days', 'Months']).default('Days'),
    gaugeType: optText(20),
    threadSpec: optText(120),
    gaugeIdNo: optText(80),
    remarks: optText(500),
    status: z.enum(INSTRUMENT_STATUSES).default('active'),
    /** The latest calibration, entered together with a new instrument. */
    lastCalibration: z.preprocess((v) => {
      const c = (v ?? {}) as Record<string, unknown>;
      return c.date || c.certificateNo || c.lab || c.receivedBy ? c : null;
    }, calibrationSchema.nullable()),
  })
  .superRefine((v, ctx) => {
    if (v.type !== 'Thread Gauge') return;
    if (!v.gaugeType) ctx.addIssue({ code: 'custom', path: ['gaugeType'], message: 'Select GO, NO-GO or BOTH' });
    if (!v.threadSpec)
      ctx.addIssue({ code: 'custom', path: ['threadSpec'], message: 'Thread specification is required' });
    if (!v.gaugeIdNo)
      ctx.addIssue({ code: 'custom', path: ['gaugeIdNo'], message: 'Gauge identification number is required' });
    if (!v.manufacturer)
      ctx.addIssue({ code: 'custom', path: ['manufacturer'], message: 'Thread gauges need the maker’s name' });
    if (!v.cycle) ctx.addIssue({ code: 'custom', path: ['cycle'], message: 'Thread gauges need a calibration cycle' });
  });
export type InstrumentInput = z.infer<typeof instrumentSchema>;

export const employeeSchema = z.object({
  code: documentNo,
  name: requiredText('Employee name', 120),
  department: optText(80),
  designation: optText(80),
  mobile: optText(20),
  email: optEmail,
  joinDate: optionalDate,
  shift: optText(20),
  /** Hours of a full day, which the attendance sheet multiplies by the days present. */
  shiftHours: z.preprocess(blankToNull, z.coerce.number().positive().max(24).nullable()),
  /** E.C. or A.C. number, as written on the attendance sheet. */
  cardNo: optText(30),
  remarks: optText(500),
  isActive: z.coerce.boolean().default(true),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

/* ---------------------------------- parts ---------------------------------- */
const specFields = {
  parameter: z.string().trim().max(120).default(''),
  spec: optText(120),
  min: optNumber,
  max: optNumber,
  instrumentId: optionalId,
  /** Instrument as written on the report; kept when an instrument is later renamed. */
  instrument: optText(160),
};
const checkLimits = (r: { min: number | null; max: number | null }, ctx: z.RefinementCtx) => {
  if ((r.min === null) !== (r.max === null))
    ctx.addIssue({ code: 'custom', path: [r.min === null ? 'min' : 'max'], message: 'Give both MIN and MAX' });
  else if (r.min !== null && r.max !== null && r.min > r.max)
    ctx.addIssue({ code: 'custom', path: ['min'], message: 'MIN is more than MAX' });
};
const tolerance = z.preprocess(
  blankToNull,
  z.coerce.number().min(0, 'Write tolerances without a sign').max(9999).nullable(),
);
export const specRowSchema = z.object(specFields).superRefine((r, ctx) => {
  if (!r.parameter) ctx.addIssue({ code: 'custom', path: ['parameter'], message: 'Parameter is required' });
  checkLimits(r, ctx);
});
export type SpecRow = z.infer<typeof specRowSchema>;

/** A dimension read from the drawing. It is checked by a person before it goes into a specification. */
export const dimensionSchema = z.object({
  parameter: requiredText('Characteristic', 120),
  nominal: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number({ error: 'Enter the nominal size' }).min(-99_999).max(99_999),
  ),
  upperTol: tolerance,
  lowerTol: tolerance,
  unit: z.enum(DIMENSION_UNITS).default('mm'),
  stage: z.enum(DIMENSION_STAGES).default('both'),
  instrumentId: optionalId,
  instrument: optText(160),
  /** Where it was found: page of the drawing and the text around it. */
  page: optCount,
  callout: optText(220),
});
export type PartDimension = z.infer<typeof dimensionSchema>;

export const partSchema = z.object({
  partNo: requiredText('Part number', 60),
  name: requiredText('Part name', 200),
  grade: optText(80),
  spec: optText(200),
  customerId: optionalId,
  supplierId: optionalId,
  customerPartNo: optText(60),
  drawingNo: optText(80),
  drawingRev: optText(20),
  weightGrams: optionalWeight,
  uom: z.enum(UNITS).default('PCS'),
  reorderLevel: optNumber,
  minStock: optNumber,
  maxStock: optNumber,
  standardCost: optNumber,
  storageLocation: optText(80),
  route: z.array(z.enum(STAGES)).transform(normaliseRoute),
  processes: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  setupSpecs: z.array(specRowSchema).max(12, 'The setup report holds 12 parameters').default([]),
  finalSpecs: z.array(specRowSchema).max(14, 'The final report holds 14 parameters').default([]),
  drawings: attachments,
  dimensions: z.array(dimensionSchema).max(200).default([]),
  isActive: z.coerce.boolean().default(true),
  /** Needed only when an instrument already assigned to a parameter is replaced. */
  instrumentChangeReason: optText(200),
  instrumentChangeDate: optionalDate,
});
export type PartInput = z.infer<typeof partSchema>;

/* ------------------------------- buyer orders ------------------------------- */
export const orderLineSchema = z.object({
  id: optionalId,
  /** A sub-item belongs to the nearest item above it. */
  type: z.enum(ORDER_LINE_TYPES).default('ITEM'),
  partId: pick('a part'),
  buyerPartNo: optText(60),
  description: optText(300),
  qty: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: 'Quantity is required' })
      .positive('Quantity must be more than 0')
      .max(9_999_999)
      .multipleOf(0.001, 'Use up to three decimals'),
  ),
  invoicedQty: z.preprocess(
    (v) => blankToNull(v) ?? 0,
    z.coerce.number().min(0, 'Cannot be negative').max(9_999_999).multipleOf(0.001, 'Use up to three decimals'),
  ),
  unit: z.enum(UNITS).default('PCS'),
  hsn: optHsn,
  rate: optMoney,
  gst: z.preprocess(blankToNull, gstRate.nullable()),
});
export const buyerOrderSchema = z.object({
  /** The firm of ours that takes the order. */
  company: z.enum(COMPANY_KEYS).default('abvigor'),
  customerId: pick('the buyer'),
  /** Left blank, the order gets a number of our own. */
  poNo: optText(60),
  poDate: dateField,
  deliveryDate: optionalDate,
  salesInvoiceNo: optText(60),
  salesInvoiceDate: optionalDate,
  currency: z.enum(CURRENCIES).default('INR'),
  remarks: optText(1000),
  attachments,
  lines: z
    .array(orderLineSchema)
    .min(1, 'Add at least one item')
    .max(200)
    .superRefine((lines, ctx) => {
      if (lines[0]?.type === 'SUB-ITEM')
        ctx.addIssue({ code: 'custom', path: [0, 'type'], message: 'The first line must be an item' });
      lines.forEach((l, i) => {
        for (const key of ['qty', 'invoicedQty'] as const)
          if (WHOLE_UNITS.includes(l.unit) && !Number.isInteger(l[key]))
            ctx.addIssue({ code: 'custom', path: [i, key], message: `${l.unit} must be a whole number` });
      });
    }),
});
export type BuyerOrderInput = z.infer<typeof buyerOrderSchema>;

/* ------------------------- supplier orders and bills ------------------------ */
export const purchaseLineSchema = z
  .object({
    /** Kept when the record is saved again, because bills point at the lines of an order. */
    id: optionalId,
    /** On a bill: the line of our order it is against. */
    orderLineId: optionalId,
    item: requiredText('Item', 300),
    hsn: optHsn,
    qty: optMoney,
    rate: optMoney,
    /** Packing and forwarding. */
    packing: optMoney,
    discount: optMoney,
    /** Left blank, it is worked out. Suppliers round it in different ways, so a bill may state its own. */
    taxable: optMoney,
    gst: gstRate.default(18),
  })
  .superRefine((l, ctx) => {
    if (l.taxable !== null) return;
    for (const key of ['qty', 'rate'] as const)
      if (l[key] === null) ctx.addIssue({ code: 'custom', path: [key], message: 'Give this, or the taxable amount' });
    if ((lineTaxable(l) ?? 0) < 0)
      ctx.addIssue({ code: 'custom', path: ['discount'], message: 'More than the amount' });
  });
export const purchaseSchema = z
  .object({
    kind: z.enum(PURCHASE_KINDS),
    supplierId: pick('the supplier'),
    /** An order left blank gets the next PI number. A bill carries the supplier's own number. */
    number: optText(60),
    date: dateField,
    /** Our order number, or how it was agreed, such as BY PHONE. */
    reference: optText(120),
    orderDate: optionalDate,
    deliveryDate: optionalDate,
    deliveryAt: optText(120),
    paymentTerm: optText(60),
    /** Off the whole order. */
    discount: z.preprocess((v) => blankToNull(v) ?? 0, z.coerce.number().min(0, 'Cannot be negative').max(999_999_999)),
    /** Grand total when it was rounded by hand. Left blank, it is worked out; a bill's to the rupee. */
    total: optMoney,
    note: optText(1000),
    attachments,
    lines: z.array(purchaseLineSchema).min(1, 'Add at least one item').max(200),
  })
  .superRefine((p, ctx) => {
    if (p.kind === 'bill' && !p.number)
      ctx.addIssue({ code: 'custom', path: ['number'], message: 'Bill number is required' });
    if (p.discount > p.lines.reduce((n, l) => n + (l.taxable ?? lineTaxable(l) ?? 0), 0))
      ctx.addIssue({ code: 'custom', path: ['discount'], message: 'More than the order comes to' });
  });
export type PurchaseInput = z.infer<typeof purchaseSchema>;
/** An order the supplier will send nothing more on, though less was billed than ordered. */
export const purchaseClosedSchema = z.object({ closed: z.boolean() });

/* -------------------------------- job cards -------------------------------- */
export const jobSchema = z.object({
  jobNo: documentNo,
  orderLineId: optionalId,
  partId: pick('a part'),
  qty: requiredInt('Quantity', 1),
  startDate: dateField,
  dueDate: optionalDate,
  /** The inspected material lot the job is cut from. */
  receiptId: optionalId,
  heatNo: optText(60),
  route: z.array(z.enum(STAGES)).transform(normaliseRoute),
  remarks: optText(1000),
});
export type JobInput = z.infer<typeof jobSchema>;

/* -------------------------------- inspections ------------------------------- */
export const inspectionRowSchema = z
  .object({
    ...specFields,
    readings: z.array(z.string().max(40)).max(12),
    /** When each reading was taken (HH:mm), kept on the setup report. */
    times: z
      .array(z.string().regex(/^(\d{2}:\d{2})?$/))
      .max(12)
      .default([]),
    result: z.enum(['OK', 'NG', '']).default(''),
  })
  .superRefine((r, ctx) => {
    checkLimits(r, ctx);
    if (!r.parameter && (r.spec || r.min !== null || r.readings.some(Boolean)))
      ctx.addIssue({ code: 'custom', path: ['parameter'], message: 'Parameter is required' });
    r.readings.forEach((v, i) => {
      if (unreadable(v, r))
        ctx.addIssue({ code: 'custom', path: ['readings', i], message: `"${v}" is not a number. Write it like 25.1` });
    });
  });
/** The instrument as it was on the day of the report. Written by the server, for traceability. */
export interface GaugeRecord {
  serialNo: string | null;
  nextDue: string | null;
  calibration: 'untracked' | 'overdue' | 'due_soon' | 'valid';
}
export type InspectionRow = z.infer<typeof inspectionRowSchema> & { gauge?: GaugeRecord | null };

export const inspectionSchema = z
  .object({
    kind: z.enum(INSPECTION_KINDS),
    date: dateField,
    jobId: optionalId,
    partId: pick('a part'),
    supplierId: optionalId,
    machineId: optionalId,
    employeeId: optionalId,
    shift: optText(20),
    heatNo: optText(60),
    lotQty: optCount,
    /** Pieces passed by final inspection; only these can be dispatched. */
    acceptedQty: optCount,
    status: z.enum(INSPECTION_STATUSES),
    rows: z.array(inspectionRowSchema).max(14),
    /** Fields that exist on one report only (invoice date, bending operator, customer approval …). */
    details: z.record(z.string().max(40), z.string().max(500)).default({}),
    remarks: optText(1000),
    inspectedBy: optText(120),
    approvedBy: optText(120),
  })
  .superRefine((v, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.kind === 'receiving') {
      if (!v.supplierId) need('supplierId', 'Select the supplier');
      if (!v.lotQty) need('lotQty', 'Lot quantity is required');
    }
    if (['cutting', 'setup', 'pipe'].includes(v.kind) && !v.machineId) need('machineId', 'Select the machine');
    if (['cutting', 'setup'].includes(v.kind) && !v.employeeId) need('employeeId', 'Select the operator');
    if (v.kind === 'setup')
      v.rows.forEach((r, i) => {
        if (r.parameter && !r.instrumentId && !r.instrument)
          ctx.addIssue({ code: 'custom', path: ['rows', i, 'instrumentId'], message: 'Select the instrument used' });
      });
    if (v.kind === 'finalqc') {
      if (!v.lotQty) need('lotQty', 'Lot quantity is required');
      if (v.status !== 'rejected' && !v.acceptedQty) need('acceptedQty', 'Enter the accepted quantity');
      if ((v.acceptedQty ?? 0) > (v.lotQty ?? 0)) need('acceptedQty', 'More than the lot quantity');
    }
  });
export type InspectionInput = z.infer<typeof inspectionSchema>;

/* ---------------------------------- jobwork --------------------------------- */
/** The old form's YES / NO choice; blank counts as NO. */
const yesNo = z.preprocess((v) => v === true || v === 'YES', z.boolean());
const invoiceFields = { invoiceReceived: yesNo, invoiceNo: optText(60) };
const checkInvoice = (v: { invoiceReceived: boolean; invoiceNo: string | null }, ctx: z.RefinementCtx) => {
  if (v.invoiceNo && !v.invoiceReceived)
    ctx.addIssue({ code: 'custom', path: ['invoiceReceived'], message: 'Choose YES, or clear the invoice number' });
};

/** Pieces that may be left uncounted, kept as 0. */
const pieces = z.preprocess(
  (v) => blankToNull(v) ?? 0,
  z.coerce.number().int().min(0, 'Cannot be negative').max(9_999_999),
);
export const jobworkSchema = z
  .object({
    /** Blank gets our own number. */
    challanNo: optText(40),
    outDate: dateField,
    jobId: optionalId,
    processorId: pick('the processor'),
    partId: pick('a part'),
    process: requiredText('Process', 80),
    /** Blank when the goods were only weighed; they are then followed in kilograms. */
    outPcs: pieces,
    outKgs: optionalWeight,
    packing: optText(80),
    dueDate: optionalDate,
    checkedBy: optText(120),
    enteredBy: optText(120),
    remarks: optText(500),
    attachments,
    ...invoiceFields,
    /** What came back, on the same form. `receiptId` names the inward entry being corrected. */
    receiptId: optionalId,
    inDate: optionalDate,
    inChallanNo: optText(40),
    inPcs: optCount,
    inKgs: optionalWeight,
  })
  .superRefine((v, ctx) => {
    checkInvoice(v, ctx);
    const refuse = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (!v.outPcs && !v.outKgs) refuse('outPcs', 'Enter the pieces, or only the weight if they were not counted');
    if (!v.outPcs && v.jobId) refuse('outPcs', 'Pieces are required for a job card');
    if (!v.receiptId && !v.inDate && !v.inChallanNo && !v.inPcs && !v.inKgs) return;
    if (!v.inDate) refuse('inDate', 'Enter the inward date');
    if (v.outPcs && !v.inPcs) refuse('inPcs', 'Enter the inward pieces');
    if (!v.outPcs && v.inPcs) refuse('inPcs', 'These goods went out by weight only');
    if (!v.outPcs && !v.inKgs) refuse('inKgs', 'Enter the inward weight');
  });
export type JobworkInput = z.infer<typeof jobworkSchema>;

export const jobworkReceiptSchema = z.object({
  date: dateField,
  challanNo: requiredText('Inward challan number', 40),
  /** 0 on a challan that went out by weight only. */
  pcs: pieces,
  kgs: optionalWeight,
  checkedBy: optText(120),
  attachments,
});
export type JobworkReceiptInput = z.infer<typeof jobworkReceiptSchema>;
export const jobworkInvoiceSchema = z.object(invoiceFields).superRefine(checkInvoice);
export type JobworkInvoiceInput = z.infer<typeof jobworkInvoiceSchema>;

/* --------------------------------- dispatch --------------------------------- */
export const dispatchSchema = z.object({
  jobId: pick('a job card'),
  date: dateField,
  qty: requiredInt('Quantity', 1),
  invoiceNo: requiredText('Sales invoice number', 60),
  vehicleNo: optText(20),
  remarks: optText(500),
  attachments,
});
export type DispatchInput = z.infer<typeof dispatchSchema>;
/** The papers can be corrected; the quantity cannot, because stock and order balances follow from it. */
export const dispatchEditSchema = dispatchSchema.omit({ jobId: true, qty: true });

/* -------------------------------- attendance -------------------------------- */
const hours = z.preprocess(blankToNull, z.coerce.number().min(0).max(24).nullable());
export const attendanceSchema = z.object({
  date: dateField,
  rows: z
    .array(
      z.object({
        employeeId: z.uuid(),
        status: z.enum(ATTENDANCE_CODES).nullable(),
        ot1: hours,
        ot2: hours,
        tiffin: z.boolean(),
      }),
    )
    .max(1000),
});
export type AttendanceInput = z.infer<typeof attendanceSchema>;

/* ----------------------------- production report ----------------------------- */
const positive = (label: string, max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: `${label} is required` })
      .gt(0, `${label} must be more than 0`)
      .max(max),
  );
/** One column of the paper report: one operator on one machine. */
export const productionRunSchema = z.object({
  operator: requiredText('Operator', 80),
  isOt: z.boolean().default(false),
  machine: requiredText('Machine', 40),
  item: requiredText('Item', 200),
  setup: optText(40),
  cycleTime: positive('Cycle time', 86_400),
  loadingTime: z.preprocess(blankToNull, z.coerce.number().min(0).max(86_400).nullable()),
  hours: positive('Total hours', 24),
  actual: requiredInt('Actual production', 0),
  settingTime: hours,
  breakdown: hours,
  noElectricity: hours,
  otHours: hours,
});
export type ProductionRunInput = z.infer<typeof productionRunSchema>;
export const productionReportSchema = z.object({
  date: dateField,
  generatorNote: optText(200),
  noOperatorNote: optText(200),
  settingNote: optText(200),
  runs: z.array(productionRunSchema).min(1, 'Add at least one machine').max(MAX_PRODUCTION_RUNS),
});
export type ProductionReportInput = z.infer<typeof productionReportSchema>;

/* ------------------------------- list queries ------------------------------- */
const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');
const optQuery = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === '' ? undefined : v), s.optional());
export const erpListSchema = pageQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(500).default(20),
  search: z.string().trim().max(100).default(''),
  includeInactive: flag,
  /** The column a list is sorted by; each list knows its own and falls back to its usual order. */
  sortBy: optQuery(z.string().max(40)),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
});
export const partyQuerySchema = erpListSchema.extend({
  city: optQuery(z.string().trim().max(80)),
  category: optQuery(z.string().trim().max(80)),
});
export const orderQuerySchema = erpListSchema.extend({ state: optQuery(z.enum(ORDER_STATES)) });
export const purchaseQuerySchema = erpListSchema.extend({
  kind: z.enum(PURCHASE_KINDS),
  supplierId: optQuery(z.uuid()),
  state: optQuery(z.enum(['open', 'billed', 'closed'])),
});
export const orderLineQuerySchema = z.object({
  supplierId: z.uuid(),
  /** The bill being edited, whose own quantities are left out of what was billed. */
  billId: optQuery(z.uuid()),
});
export const jobQuerySchema = erpListSchema.extend({
  status: optQuery(z.enum(JOB_STATUSES)),
  stage: optQuery(z.enum(STAGES)),
  orderId: optQuery(z.uuid()),
});
export const inspectionQuerySchema = erpListSchema.extend({
  kind: optQuery(z.enum(INSPECTION_KINDS)),
  status: optQuery(z.enum(INSPECTION_STATUSES)),
});
export const jobworkQuerySchema = erpListSchema.extend({
  state: optQuery(z.enum(['pending', 'completed', 'invoice_pending'])),
  processorId: optQuery(z.uuid()),
  month: optQuery(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)),
});
export const monthSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month') });
export type ErpListQuery = z.infer<typeof erpListSchema>;
export type PartyQuery = z.infer<typeof partyQuerySchema>;
export type OrderQuery = z.infer<typeof orderQuerySchema>;
export type PurchaseQuery = z.infer<typeof purchaseQuerySchema>;
export type JobQuery = z.infer<typeof jobQuerySchema>;
export type InspectionQuery = z.infer<typeof inspectionQuerySchema>;
export type JobworkQuery = z.infer<typeof jobworkQuerySchema>;
