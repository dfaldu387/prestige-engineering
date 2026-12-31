import type {
  Attachment,
  CompanyKey,
  PurchaseKind,
  InspectionRow,
  PartDimension,
  SpecRow,
  Stage,
} from '@abvigor/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/* -------------------------------------------------------------------------- */
/* Shared column helpers                                                       */
/* -------------------------------------------------------------------------- */

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/* -------------------------------------------------------------------------- */
/* admins – back-office operators                                              */
/* -------------------------------------------------------------------------- */

export const admins = pgTable(
  'admins',
  {
    id: id(),
    email: varchar('email', { length: 254 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    phone: varchar('phone', { length: 20 }),
    jobTitle: varchar('job_title', { length: 120 }),
    department: varchar('department', { length: 120 }),
    avatarUrl: text('avatar_url'),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('admins_email_active_uidx')
      .on(t.email)
      .where(sql`${t.deletedAt} is null`),
    index('admins_status_idx').on(t.status),
    index('admins_deleted_at_idx').on(t.deletedAt),
    check('admins_status_chk', sql`${t.status} in ('active', 'inactive')`),
    check('admins_email_lower_chk', sql`${t.email} = lower(${t.email})`),
  ],
);

/* -------------------------------------------------------------------------- */
/* roles & permissions (RBAC)                                                  */
/* -------------------------------------------------------------------------- */

export const roles = pgTable(
  'roles',
  {
    id: id(),
    name: varchar('name', { length: 80 }).notNull(),
    slug: varchar('slug', { length: 80 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('roles_slug_active_uidx')
      .on(t.slug)
      .where(sql`${t.deletedAt} is null`),
    uniqueIndex('roles_name_active_uidx')
      .on(t.name)
      .where(sql`${t.deletedAt} is null`),
    index('roles_is_active_idx').on(t.isActive),
  ],
);

/**
 * Permissions are data, not code: new modules add rows here, so the schema
 * never needs restructuring to support them.
 */
export const permissions = pgTable(
  'permissions',
  {
    id: id(),
    key: varchar('key', { length: 100 }).notNull().unique(),
    module: varchar('module', { length: 50 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    category: varchar('category', { length: 80 }).notNull(),
    label: varchar('label', { length: 80 }).notNull(),
    description: text('description').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('permissions_module_idx').on(t.module)],
);

export const adminRoles = pgTable(
  'admin_roles',
  {
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedBy: uuid('assigned_by').references(() => admins.id, { onDelete: 'set null' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.roleId] }), index('admin_roles_role_idx').on(t.roleId)],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.roleId, t.permissionId] }),
    index('role_permissions_permission_idx').on(t.permissionId),
  ],
);

/* -------------------------------------------------------------------------- */
/* sessions (refresh tokens) – only SHA-256 hashes are stored                  */
/* -------------------------------------------------------------------------- */

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    refreshTokenHash: varchar('refresh_token_hash', { length: 64 }).notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: varchar('user_agent', { length: 512 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: varchar('revoked_reason', { length: 40 }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_uidx').on(t.refreshTokenHash),
    index('sessions_admin_idx').on(t.adminId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: id(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('password_reset_token_hash_uidx').on(t.tokenHash),
    index('password_reset_admin_idx').on(t.adminId),
  ],
);

/* -------------------------------------------------------------------------- */
/* security & audit                                                            */
/* -------------------------------------------------------------------------- */

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: id(),
    email: varchar('email', { length: 254 }).notNull(),
    adminId: uuid('admin_id').references(() => admins.id, { onDelete: 'set null' }),
    success: boolean('success').notNull(),
    failureReason: varchar('failure_reason', { length: 40 }),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: varchar('user_agent', { length: 512 }),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_idx').on(t.email, t.createdAt),
    index('login_attempts_admin_created_idx').on(t.adminId, t.createdAt),
    index('login_attempts_created_idx').on(t.createdAt),
  ],
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: id(),
    actorId: uuid('actor_id').references(() => admins.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 100 }).notNull(),
    entityType: varchar('entity_type', { length: 60 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }),
    metadata: jsonb('metadata'),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: varchar('user_agent', { length: 512 }),
    createdAt: createdAt(),
  },
  (t) => [
    index('activity_logs_created_idx').on(t.createdAt),
    index('activity_logs_actor_idx').on(t.actorId, t.createdAt),
    index('activity_logs_entity_idx').on(t.entityType, t.entityId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 160 }).notNull(),
    body: text('body'),
    type: varchar('type', { length: 40 }).notNull().default('info'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_admin_read_idx').on(t.adminId, t.readAt, t.createdAt)],
);
/* -------------------------------------------------------------------------- */
/* masters                                                                     */
/* -------------------------------------------------------------------------- */

const weight = (name: string) => numeric(name, { precision: 12, scale: 3, mode: 'number' });
const amount = (name: string) => numeric(name, { precision: 14, scale: 3, mode: 'number' });
const rate = (name: string) => numeric(name, { precision: 14, scale: 4, mode: 'number' });
const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: 'number' });
const isActive = () => boolean('is_active').notNull().default(true);
const createdBy = () => uuid('created_by').references(() => admins.id, { onDelete: 'set null' });
const attachments = () => jsonb('attachments').$type<Attachment[]>().notNull().default([]);

/** Buyers, suppliers and outside processors. */
export const parties = pgTable(
  'parties',
  {
    id: id(),
    kind: varchar('kind', { length: 12 }).notNull(),
    code: varchar('code', { length: 20 }).notNull().unique(),
    name: varchar('name', { length: 160 }).notNull(),
    companyName: varchar('company_name', { length: 160 }),
    contactPerson: varchar('contact_person', { length: 120 }),
    mobile: varchar('mobile', { length: 20 }),
    altMobile: varchar('alt_mobile', { length: 20 }),
    email: varchar('email', { length: 254 }),
    gst: varchar('gst', { length: 15 }),
    pan: varchar('pan', { length: 10 }),
    address: text('address'),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    pinCode: varchar('pin_code', { length: 10 }),
    msme: varchar('msme', { length: 30 }),
    category: varchar('category', { length: 80 }),
    remarks: text('remarks'),
    isActive: isActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('parties_kind_name_uidx').on(t.kind, sql`lower(${t.name})`),
    // Units of one company share its GST number, each at its own address.
    uniqueIndex('parties_kind_gst_address_uidx').on(t.kind, t.gst, sql`lower(coalesce(${t.address}, ''))`),
    check('parties_kind_chk', sql`${t.kind} in ('customer', 'supplier', 'processor')`),
  ],
);

export const machines = pgTable('machines', {
  id: id(),
  number: varchar('number', { length: 40 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  type: varchar('type', { length: 80 }),
  location: varchar('location', { length: 80 }),
  remarks: text('remarks'),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const processes = pgTable('processes', {
  id: id(),
  name: varchar('name', { length: 80 }).notNull().unique(),
  category: varchar('category', { length: 80 }),
  description: text('description'),
  sequence: integer('sequence').notNull().default(0),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const instruments = pgTable('instruments', {
  id: id(),
  code: varchar('code', { length: 40 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  type: varchar('type', { length: 40 }).notNull(),
  serialNo: varchar('serial_no', { length: 80 }),
  manufacturer: varchar('manufacturer', { length: 120 }),
  model: varchar('model', { length: 80 }),
  range: varchar('range', { length: 80 }),
  leastCount: varchar('least_count', { length: 40 }),
  location: varchar('location', { length: 80 }),
  custodian: varchar('custodian', { length: 120 }),
  cycle: integer('cycle'),
  cycleUnit: varchar('cycle_unit', { length: 8 }).$type<'Days' | 'Months'>().notNull().default('Days'),
  gaugeType: varchar('gauge_type', { length: 20 }),
  threadSpec: varchar('thread_spec', { length: 120 }),
  gaugeIdNo: varchar('gauge_id_no', { length: 80 }),
  remarks: text('remarks'),
  status: varchar('status', { length: 16 }).$type<'active' | 'under_repair' | 'inactive'>().notNull().default('active'),
  lastCalibrated: date('last_calibrated'),
  nextDue: date('next_due'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const calibrations = pgTable(
  'calibrations',
  {
    id: id(),
    instrumentId: uuid('instrument_id')
      .notNull()
      .references(() => instruments.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    lab: varchar('lab', { length: 120 }).notNull(),
    certificateNo: varchar('certificate_no', { length: 80 }).notNull(),
    result: varchar('result', { length: 12 }).$type<'PASS' | 'FAIL' | 'CONDITIONAL'>().notNull(),
    nextDue: date('next_due'),
    receivedBy: varchar('received_by', { length: 120 }),
    notes: text('notes'),
    createdAt: createdAt(),
  },
  (t) => [index('calibrations_instrument_idx').on(t.instrumentId, t.date)],
);

export const employees = pgTable('employees', {
  id: id(),
  code: varchar('code', { length: 20 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  department: varchar('department', { length: 80 }),
  designation: varchar('designation', { length: 80 }),
  mobile: varchar('mobile', { length: 20 }),
  email: varchar('email', { length: 254 }),
  joinDate: date('join_date'),
  shift: varchar('shift', { length: 20 }),
  shiftHours: numeric('shift_hours', { precision: 4, scale: 2, mode: 'number' }),
  cardNo: varchar('card_no', { length: 30 }),
  remarks: text('remarks'),
  isActive: isActive(),
  /** Row of this employee in the company's attendance workbook, so the monthly export fills the same line. */
  templateRow: integer('template_row'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const attendance = pgTable(
  'attendance',
  {
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'restrict' }),
    date: date('date').notNull(),
    status: varchar('status', { length: 2 }).$type<'P' | 'A' | 'L' | 'HD'>().notNull(),
    ot1: numeric('ot1', { precision: 5, scale: 2, mode: 'number' }),
    ot2: numeric('ot2', { precision: 5, scale: 2, mode: 'number' }),
    tiffin: boolean('tiffin').notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.employeeId, t.date] }),
    index('attendance_date_idx').on(t.date),
    check('attendance_status_chk', sql`${t.status} in ('P', 'A', 'L', 'HD')`),
  ],
);

const hours = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' });
/** Daily CNC production report, one for each day. */
export const productionReports = pgTable('production_reports', {
  id: id(),
  date: date('date').notNull().unique(),
  generatorNote: varchar('generator_note', { length: 200 }),
  noOperatorNote: varchar('no_operator_note', { length: 200 }),
  settingNote: varchar('setting_note', { length: 200 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Names are kept as written on the shop's sheet, which uses short names that are not in the masters. */
export const productionRuns = pgTable(
  'production_runs',
  {
    id: id(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => productionReports.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    operator: varchar('operator', { length: 80 }).notNull(),
    isOt: boolean('is_ot').notNull().default(false),
    machine: varchar('machine', { length: 40 }).notNull(),
    item: varchar('item', { length: 200 }).notNull(),
    setup: varchar('setup', { length: 40 }),
    cycleTime: numeric('cycle_time', { precision: 9, scale: 2, mode: 'number' }).notNull(),
    loadingTime: numeric('loading_time', { precision: 9, scale: 2, mode: 'number' }),
    hours: hours('hours').notNull(),
    actual: integer('actual').notNull(),
    settingTime: hours('setting_time'),
    breakdown: hours('breakdown'),
    noElectricity: hours('no_electricity'),
    otHours: hours('ot_hours'),
  },
  (t) => [
    uniqueIndex('production_runs_report_uidx').on(t.reportId, t.sequence),
    check('production_runs_target_chk', sql`${t.cycleTime} > 0 and ${t.hours} > 0 and ${t.actual} >= 0`),
  ],
);

export const parts = pgTable('parts', {
  id: id(),
  partNo: varchar('part_no', { length: 60 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  grade: varchar('grade', { length: 80 }),
  spec: varchar('spec', { length: 200 }),
  customerId: uuid('customer_id').references(() => parties.id, { onDelete: 'restrict' }),
  supplierId: uuid('supplier_id').references(() => parties.id, { onDelete: 'restrict' }),
  customerPartNo: varchar('customer_part_no', { length: 60 }),
  drawingNo: varchar('drawing_no', { length: 80 }),
  drawingRev: varchar('drawing_rev', { length: 20 }),
  weightGrams: weight('weight_grams'),
  uom: varchar('uom', { length: 10 }).notNull().default('PCS'),
  reorderLevel: amount('reorder_level'),
  minStock: amount('min_stock'),
  maxStock: amount('max_stock'),
  standardCost: amount('standard_cost'),
  storageLocation: varchar('storage_location', { length: 80 }),
  route: jsonb('route').$type<Stage[]>().notNull(),
  processes: jsonb('processes').$type<string[]>().notNull().default([]),
  setupSpecs: jsonb('setup_specs').$type<SpecRow[]>().notNull().default([]),
  finalSpecs: jsonb('final_specs').$type<SpecRow[]>().notNull().default([]),
  drawings: jsonb('drawings').$type<Attachment[]>().notNull().default([]),
  dimensions: jsonb('dimensions').$type<PartDimension[]>().notNull().default([]),
  isActive: isActive(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Audit of measuring instruments swapped on a part's specification. */
export const instrumentChanges = pgTable(
  'instrument_changes',
  {
    id: id(),
    partId: uuid('part_id')
      .notNull()
      .references(() => parts.id, { onDelete: 'cascade' }),
    specGroup: varchar('spec_group', { length: 20 }).notNull(),
    parameter: varchar('parameter', { length: 120 }).notNull(),
    previous: varchar('previous', { length: 160 }).notNull(),
    next: varchar('next', { length: 160 }).notNull(),
    reason: varchar('reason', { length: 200 }).notNull(),
    changedOn: date('changed_on')
      .notNull()
      .default(sql`(now() at time zone 'Asia/Kolkata')::date`),
    changedBy: uuid('changed_by').references(() => admins.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('instrument_changes_part_idx').on(t.partId)],
);

/** Uploaded documents. The content sits in the upload folder under a random name. */
export const files = pgTable('files', {
  id: id(),
  name: varchar('name', { length: 200 }).notNull(),
  mime: varchar('mime', { length: 100 }).notNull(),
  size: integer('size').notNull(),
  storedName: varchar('stored_name', { length: 80 }).notNull(),
  /** ERP module whose view right is needed to open the file. */
  module: varchar('module', { length: 20 }).notNull(),
  uploadedBy: uuid('uploaded_by').references(() => admins.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/* -------------------------------------------------------------------------- */
/* the flow: buyer order -> job card -> inspections / jobwork -> dispatch      */
/* -------------------------------------------------------------------------- */

export const buyerOrders = pgTable(
  'buyer_orders',
  {
    id: id(),
    company: varchar('company', { length: 10 }).$type<CompanyKey>().notNull().default('abvigor'),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    poNo: varchar('po_no', { length: 60 }).notNull(),
    poDate: date('po_date').notNull(),
    deliveryDate: date('delivery_date'),
    salesInvoiceNo: varchar('sales_invoice_no', { length: 60 }),
    salesInvoiceDate: date('sales_invoice_date'),
    currency: varchar('currency', { length: 5 }).notNull().default('INR'),
    remarks: text('remarks'),
    attachments: attachments(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('buyer_orders_customer_po_uidx').on(t.customerId, sql`lower(${t.poNo})`),
    index('buyer_orders_date_idx').on(t.poDate),
  ],
);

export const buyerOrderLines = pgTable(
  'buyer_order_lines',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => buyerOrders.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    type: varchar('type', { length: 8 }).$type<'ITEM' | 'SUB-ITEM'>().notNull().default('ITEM'),
    partId: uuid('part_id')
      .notNull()
      .references(() => parts.id, { onDelete: 'restrict' }),
    buyerPartNo: varchar('buyer_part_no', { length: 60 }),
    description: varchar('description', { length: 300 }),
    qty: amount('qty').notNull(),
    /** Billed on our sales invoices, in the unit of the line. */
    invoicedQty: amount('invoiced_qty').notNull().default(0),
    unit: varchar('unit', { length: 10 }).notNull().default('PCS'),
    /** The quantity in pieces. Job cards and dispatches are compared with this, whatever the unit. */
    pcs: integer('pcs').notNull(),
    hsn: varchar('hsn', { length: 8 }),
    rate: rate('rate'),
    gst: numeric('gst', { precision: 5, scale: 2, mode: 'number' }),
  },
  (t) => [
    index('buyer_order_lines_order_idx').on(t.orderId, t.sequence),
    check('buyer_order_lines_qty_chk', sql`${t.qty} > 0`),
  ],
);

/** Purchase orders we give to suppliers, and the bills they send. */
export const purchases = pgTable(
  'purchases',
  {
    id: id(),
    kind: varchar('kind', { length: 5 }).$type<PurchaseKind>().notNull(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    number: varchar('number', { length: 60 }).notNull(),
    date: date('date').notNull(),
    reference: varchar('reference', { length: 120 }),
    orderDate: date('order_date'),
    deliveryDate: date('delivery_date'),
    deliveryAt: varchar('delivery_at', { length: 120 }),
    paymentTerm: varchar('payment_term', { length: 60 }),
    discount: money('discount').notNull().default(0),
    /** Grand total as printed. */
    total: money('total').notNull(),
    /** Set by hand on an order that will not be billed in full. */
    closed: boolean('closed').notNull().default(false),
    note: text('note'),
    attachments: attachments(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('purchases_order_number_uidx')
      .on(sql`lower(${t.number})`)
      .where(sql`${t.kind} = 'order'`),
    // Suppliers start their bill numbers again every financial year.
    uniqueIndex('purchases_bill_number_uidx')
      .on(t.supplierId, sql`lower(${t.number})`, sql`extract(year from ${t.date} - interval '3 months')`)
      .where(sql`${t.kind} = 'bill'`),
    index('purchases_date_idx').on(t.kind, t.date),
    check('purchases_kind_chk', sql`${t.kind} in ('order', 'bill')`),
  ],
);

export const purchaseLines = pgTable(
  'purchase_lines',
  {
    id: id(),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    /** On a bill: the line of our order it is against. */
    orderLineId: uuid('order_line_id').references((): AnyPgColumn => purchaseLines.id, { onDelete: 'restrict' }),
    item: varchar('item', { length: 300 }).notNull(),
    hsn: varchar('hsn', { length: 8 }),
    qty: amount('qty'),
    rate: rate('rate'),
    packing: money('packing'),
    discount: money('discount'),
    taxable: money('taxable').notNull(),
    gst: numeric('gst', { precision: 5, scale: 2, mode: 'number' }).notNull(),
  },
  (t) => [
    index('purchase_lines_purchase_idx').on(t.purchaseId, t.sequence),
    index('purchase_lines_order_line_idx').on(t.orderLineId),
  ],
);

export const inspections = pgTable(
  'inspections',
  {
    id: id(),
    kind: varchar('kind', { length: 12 }).notNull(),
    reportNo: varchar('report_no', { length: 30 }).notNull().unique(),
    date: date('date').notNull(),
    jobId: uuid('job_id').references((): AnyPgColumn => jobs.id, { onDelete: 'restrict' }),
    partId: uuid('part_id')
      .notNull()
      .references(() => parts.id, { onDelete: 'restrict' }),
    supplierId: uuid('supplier_id').references(() => parties.id, { onDelete: 'restrict' }),
    machineId: uuid('machine_id').references(() => machines.id, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'restrict' }),
    shift: varchar('shift', { length: 20 }),
    heatNo: varchar('heat_no', { length: 60 }),
    lotQty: integer('lot_qty'),
    acceptedQty: integer('accepted_qty'),
    status: varchar('status', { length: 12 }).notNull(),
    rows: jsonb('rows').$type<InspectionRow[]>().notNull(),
    details: jsonb('details').$type<Record<string, string>>().notNull().default({}),
    remarks: text('remarks'),
    inspectedBy: varchar('inspected_by', { length: 120 }),
    approvedBy: varchar('approved_by', { length: 120 }),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('inspections_kind_date_idx').on(t.kind, t.date),
    index('inspections_job_idx').on(t.jobId),
    index('inspections_part_idx').on(t.partId),
    check('inspections_status_chk', sql`${t.status} in ('accepted', 'deviation', 'rejected')`),
  ],
);

/** Job card. Its progress is always worked out from the records linked to it, never stored. */
export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    jobNo: varchar('job_no', { length: 30 }).notNull().unique(),
    orderLineId: uuid('order_line_id').references(() => buyerOrderLines.id, { onDelete: 'restrict' }),
    partId: uuid('part_id')
      .notNull()
      .references(() => parts.id, { onDelete: 'restrict' }),
    qty: integer('qty').notNull(),
    startDate: date('start_date').notNull(),
    dueDate: date('due_date'),
    /** Receiving report of the material lot. One lot can feed several jobs. */
    receiptId: uuid('receipt_id').references((): AnyPgColumn => inspections.id, { onDelete: 'restrict' }),
    heatNo: varchar('heat_no', { length: 60 }),
    route: jsonb('route').$type<Stage[]>().notNull(),
    remarks: text('remarks'),
    /** Closed short: the job is finished although fewer pieces than planned were dispatched. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('jobs_order_line_idx').on(t.orderLineId),
    index('jobs_part_idx').on(t.partId),
    check('jobs_qty_chk', sql`${t.qty} > 0`),
  ],
);

/** Outward jobwork challan. Pieces may come back over several inward challans. */
export const jobwork = pgTable(
  'jobwork',
  {
    id: id(),
    challanNo: varchar('challan_no', { length: 40 }).notNull().unique(),
    outDate: date('out_date').notNull(),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'restrict' }),
    processorId: uuid('processor_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    partId: uuid('part_id')
      .notNull()
      .references(() => parts.id, { onDelete: 'restrict' }),
    process: varchar('process', { length: 80 }).notNull(),
    outPcs: integer('out_pcs').notNull(),
    outKgs: weight('out_kgs'),
    /** Weight per piece on the day it went out, so later edits of the part do not change old challans. */
    weightGrams: weight('weight_grams'),
    packing: varchar('packing', { length: 80 }),
    dueDate: date('due_date'),
    invoiceReceived: boolean('invoice_received').notNull().default(false),
    invoiceNo: varchar('invoice_no', { length: 60 }),
    checkedBy: varchar('checked_by', { length: 120 }),
    /** Who made the entry on paper; blank means the signed-in person. */
    enteredBy: varchar('entered_by', { length: 120 }),
    remarks: text('remarks'),
    attachments: attachments(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('jobwork_job_idx').on(t.jobId),
    index('jobwork_processor_idx').on(t.processorId, t.outDate),
    // Goods that were weighed but not counted have 0 pieces.
    check(
      'jobwork_pcs_chk',
      sql`${t.outPcs} > 0 or (${t.outPcs} = 0 and coalesce(${t.outKgs}, 0) > 0 and ${t.jobId} is null)`,
    ),
  ],
);

export const jobworkReceipts = pgTable(
  'jobwork_receipts',
  {
    id: id(),
    jobworkId: uuid('jobwork_id')
      .notNull()
      .references(() => jobwork.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    challanNo: varchar('challan_no', { length: 40 }),
    pcs: integer('pcs').notNull(),
    kgs: weight('kgs'),
    checkedBy: varchar('checked_by', { length: 120 }),
    attachments: attachments(),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [
    index('jobwork_receipts_jobwork_idx').on(t.jobworkId),
    check('jobwork_receipts_pcs_chk', sql`${t.pcs} > 0 or (${t.pcs} = 0 and coalesce(${t.kgs}, 0) > 0)`),
  ],
);

export const dispatches = pgTable(
  'dispatches',
  {
    id: id(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'restrict' }),
    date: date('date').notNull(),
    qty: integer('qty').notNull(),
    invoiceNo: varchar('invoice_no', { length: 60 }).notNull(),
    vehicleNo: varchar('vehicle_no', { length: 20 }),
    remarks: text('remarks'),
    attachments: attachments(),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [
    index('dispatches_job_idx').on(t.jobId),
    index('dispatches_date_idx').on(t.date),
    check('dispatches_qty_chk', sql`${t.qty} > 0`),
  ],
);

export const schema = {
  parties,
  machines,
  processes,
  instruments,
  calibrations,
  employees,
  attendance,
  parts,
  instrumentChanges,
  files,
  buyerOrders,
  buyerOrderLines,
  inspections,
  jobs,
  jobwork,
  jobworkReceipts,
  dispatches,
  admins,
  roles,
  permissions,
  adminRoles,
  rolePermissions,
  sessions,
  passwordResetTokens,
  loginAttempts,
  activityLogs,
  notifications,
};
