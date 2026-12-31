/**
 * The shop's flow: a buyer order line is made on job cards; each job card passes the inspections of its
 * route, goes outside for jobwork where needed, is cleared by final inspection and is then dispatched.
 */
export const STAGES = ['receiving', 'cutting', 'setup', 'pipe', 'jobwork', 'finalqc', 'dispatch'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  receiving: 'Receiving QC',
  cutting: 'Cutting QC',
  setup: 'Setup QC',
  pipe: 'Pipe QC',
  jobwork: 'Jobwork',
  finalqc: 'Final QC',
  dispatch: 'Dispatch',
};

/** Every job is finally inspected before it leaves, so these two cannot be taken off a route. */
export const REQUIRED_STAGES: readonly Stage[] = ['finalqc', 'dispatch'];
export const DEFAULT_ROUTE: readonly Stage[] = ['receiving', 'cutting', 'setup', 'finalqc', 'dispatch'];

/** Puts a route in shop order and makes sure the required stages are on it. */
export function normaliseRoute(route: readonly string[]): Stage[] {
  return STAGES.filter((s) => REQUIRED_STAGES.includes(s) || route.includes(s));
}

export const STAGE_STATES = ['pending', 'active', 'done', 'rejected'] as const;
export type StageState = (typeof STAGE_STATES)[number];

export const INSPECTION_KINDS = ['receiving', 'cutting', 'setup', 'pipe', 'finalqc'] as const;
export type InspectionKind = (typeof INSPECTION_KINDS)[number];

/** Titles, form numbers and number series of the controlled reports. */
export const INSPECTIONS: Record<InspectionKind, { title: string; short: string; formNo: string; prefix: string }> = {
  receiving: { title: 'Receiving QC', short: 'Receiving', formNo: 'F QC 01 (00 / 01.04.25)', prefix: 'RI' },
  cutting: { title: 'Cutting QC', short: 'Cutting', formNo: 'F QC 11 (00 / 01.04.25)', prefix: 'CI' },
  setup: { title: 'Setup QC', short: 'Setup', formNo: 'F QC 02 (00 / 01.04.25)', prefix: 'SI' },
  pipe: { title: 'Pipe Setup QC', short: 'Pipe setup', formNo: 'F QC 12 (00 / 01.04.25)', prefix: 'PI' },
  finalqc: { title: 'Final QC', short: 'Final', formNo: 'F QC 03 (00 / 01.04.25)', prefix: 'FI' },
};

export const INSPECTION_STATUSES = ['accepted', 'deviation', 'rejected'] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];
export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  accepted: 'Accepted',
  deviation: 'Under deviation',
  rejected: 'Rejected',
};

/** Reading columns of each report, as printed on the paper form. */
export const READING_COLUMNS: Record<InspectionKind, readonly string[]> = {
  receiving: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10'],
  cutting: ['8:30', '9:30', '10:30', '11:30', '1:30', '2:30', '3:30', '4:30', '5:30', '6:30'],
  // The fourth reading falls in the lunch break on the paper form; it is kept so columns line up.
  setup: ['First off', '9:30', '10:30', '11:30', 'Lunch', '1:30', '2:30', '3:30', '4:30', '5:30', '6:30', 'Last off'],
  pipe: ['First', 'Obs 1', 'Obs 2', 'Obs 3', 'Last'],
  finalqc: ['S1', 'S2', 'S3', 'S4', 'S5'],
};
export const MAX_ROWS: Record<InspectionKind, number> = { receiving: 6, cutting: 4, setup: 12, pipe: 11, finalqc: 14 };

/** The fixed checks of the pipe report (F QC 12): stage, check, specification, instrument, sample size. */
export const PIPE_CHECKS: ReadonlyArray<readonly [string, string, string, string, string]> = [
  ['Cutting / pipe dimensions', 'Pipe Outer Diameter (OD)', 'mm ±', 'V.C.', '5 Nos.'],
  ['Cutting / pipe dimensions', 'Pipe Length', 'mm ±', 'Measuring Tape', '5 Nos.'],
  ['Cutting / pipe dimensions', 'Pipe Thickness', 'mm ±', 'V.C.', '5 Nos.'],
  ['Bending', 'Bend Position', 'As per Drawing', 'H.G. / Fixture', '5 Nos.'],
  ['Welding & assembly', 'Welding Quality', 'No Crack/Porosity', 'Visual Inspection', '1'],
  ['Welding & assembly', 'Assembly 1', 'As per Drawing', '', '5 Nos.'],
  ['Welding & assembly', 'Assembly 2', 'As per Drawing', '', '5 Nos.'],
  ['Final fitment, leakage & coating', 'Fitment Check', 'As Master Sample', 'Checking Fixture', '2 Nos.'],
  ['Final fitment, leakage & coating', 'Leakage Test', 'Pressure/No Leak', 'Leakage Tester', '2 Nos.'],
  ['Final fitment, leakage & coating', 'Coating', 'As per Drawing', 'Coating Thickness Tester / Visual', '2 Nos.'],
  ['Final fitment, leakage & coating', 'Surface Finish', 'No Dent/Scratch', 'Visual Inspection', '1'],
];

export const PARTY_KINDS = ['customer', 'supplier', 'processor'] as const;
export type PartyKind = (typeof PARTY_KINDS)[number];
export const PARTY_LABELS: Record<PartyKind, string> = {
  customer: 'Buyer',
  supplier: 'Supplier',
  processor: 'Processor',
};

/** GST state codes and names, in code order. Records hold the name. */
export const GST_STATES = [
  ['01', 'Jammu & Kashmir'],
  ['02', 'Himachal Pradesh'],
  ['03', 'Punjab'],
  ['04', 'Chandigarh'],
  ['05', 'Uttarakhand'],
  ['06', 'Haryana'],
  ['07', 'Delhi'],
  ['08', 'Rajasthan'],
  ['09', 'Uttar Pradesh'],
  ['10', 'Bihar'],
  ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'],
  ['13', 'Nagaland'],
  ['14', 'Manipur'],
  ['15', 'Mizoram'],
  ['16', 'Tripura'],
  ['17', 'Meghalaya'],
  ['18', 'Assam'],
  ['19', 'West Bengal'],
  ['20', 'Jharkhand'],
  ['21', 'Odisha'],
  ['22', 'Chhattisgarh'],
  ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'],
  ['26', 'Dadra & Nagar Haveli and Daman & Diu'],
  ['27', 'Maharashtra'],
  ['29', 'Karnataka'],
  ['30', 'Goa'],
  ['31', 'Lakshadweep'],
  ['32', 'Kerala'],
  ['33', 'Tamil Nadu'],
  ['34', 'Puducherry'],
  ['35', 'Andaman & Nicobar Islands'],
  ['36', 'Telangana'],
  ['37', 'Andhra Pradesh'],
  ['38', 'Ladakh'],
  ['96', 'Outside India'],
  ['97', 'Other Territory'],
] as const;

/** Papers of our purchasing: the order we give a supplier, and the bill the supplier sends. */
export const PURCHASE_KINDS = ['order', 'bill'] as const;
export type PurchaseKind = (typeof PURCHASE_KINDS)[number];

export const UNITS = ['PCS', 'KGS', 'NOS', 'SET', 'MTR', 'BOX', 'LOT', 'OTHER'] as const;
/** Units counted in whole pieces; the rest may be ordered in fractions. */
export const WHOLE_UNITS: readonly string[] = ['PCS', 'NOS', 'SET', 'BOX'];
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'OTHER'] as const;
export const ORDER_LINE_TYPES = ['ITEM', 'SUB-ITEM'] as const;
/** Reports that go into which specification of the part. */
export const DIMENSION_STAGES = ['setup', 'final', 'both'] as const;
export const DIMENSION_STAGE_LABELS: Record<(typeof DIMENSION_STAGES)[number], string> = {
  setup: 'Setup QC',
  final: 'Final QC',
  both: 'Setup and final',
};
export const DIMENSION_UNITS = ['mm', 'µm', 'inch', '°', 'mm²'] as const;
export const INSTRUMENT_CHANGE_REASONS = [
  'Instrument wear and tear',
  'Loss of measuring accuracy',
  'Instrument damage or malfunction',
  'Calibration failure',
] as const;
export const SHIFTS = ['Day', 'Night', 'General', 'Rotational'] as const;
export const DEPARTMENTS = [
  'CNC / Machining',
  'Pipe section',
  'Quality Control',
  'Production',
  'Maintenance',
  'Stores',
  'Purchase',
  'Sales',
  'Accounts',
  'Administration',
  'Other',
] as const;
export const DEFAULT_PROCESSES = [
  'Machining',
  'Heat Treatment',
  'Plating',
  'Bending',
  'Welding',
  'Cutting',
  'Pipe Setup',
  'Grinding',
  'Drilling',
  'Assembly',
  'Painting / Coating',
  'Other',
] as const;
export const INSTRUMENT_TYPES = [
  'Vernier Caliper',
  'Micrometer',
  'Height Gauge',
  'Thread Gauge',
  'Dial Gauge',
  'Bore Gauge',
  'Other',
] as const;
export const INSTRUMENT_STATUSES = ['active', 'under_repair', 'inactive'] as const;
export const CALIBRATION_RESULTS = ['PASS', 'FAIL', 'CONDITIONAL'] as const;

export const ATTENDANCE_CODES = ['P', 'A', 'L', 'HD'] as const;
export type AttendanceCode = (typeof ATTENDANCE_CODES)[number];
export const ATTENDANCE_LABELS: Record<AttendanceCode, string> = {
  P: 'Present',
  A: 'Absent',
  L: 'Leave',
  HD: 'Half day',
};

/** Built, but switched off to match the modules AB Vigor uses. Remove a name here to bring the module back. */
export const HIDDEN_MODULES: readonly string[] = ['jobs', 'dispatch'];

export const ORDER_STATES = ['open', 'partial', 'completed', 'over', 'cancelled'] as const;
export type OrderState = (typeof ORDER_STATES)[number];
export const JOB_STATUSES = ['open', 'completed', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
