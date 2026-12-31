import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  DEPARTMENTS,
  GST_STATES,
  PARTY_LABELS,
  SHIFTS,
  employeeSchema,
  machineSchema,
  partySchema,
  processSchema,
  type Employee,
  type Machine,
  type Party,
  type PartyKind,
  type Process,
} from '@abvigor/shared';
import type { Column } from '../../components/common/data-table';
import { ACTIVE_FILTER, ListPage, Stacked, type ListFilter } from '../../components/common/list-page';
import { MoreDetails } from '../../components/common/more-details';
import { FieldGrid, RecordDialog, type FieldDef } from '../../components/common/record-dialog';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { plain, useLookups } from '../../lib/erp';
import type { RegisterKey } from '../../lib/excel/registers';
import { formatDay, formatNumber } from '../../lib/format';
import { ProcessorAccount, type AccountOf } from '../jobwork/processor-account';
import { DeleteButton, EditButton } from './record-actions';

export const ACTIVE_FIELD: FieldDef = {
  name: 'isActive',
  label: 'Status',
  type: 'select',
  options: [
    { value: 'true', label: 'Active' },
    { value: '', label: 'Inactive' },
  ],
};
export const inactiveBadge = (row: { isActive: boolean }) =>
  row.isActive ? null : (
    <Badge tone="neutral" className="ml-1.5">
      Inactive
    </Badge>
  );
/** The status select works with text; the schemas read '' as inactive. */
export const withStatusText = <T extends { isActive: boolean }>(row: T) => ({
  ...row,
  isActive: row.isActive ? 'true' : '',
});

type Row = { id: string; isActive: boolean };

/** A register with an add/edit form. Parties, machines, processes and employees all work this way. */
function SimpleMaster<T extends Row>({
  title,
  what,
  path,
  query = {},
  module = 'masters',
  schema,
  fields,
  more,
  blank,
  columns,
  nameOf,
  search,
  register,
  filters = [],
  hasStatus = true,
  pageActions,
  onRowClick,
}: {
  title: string;
  what: string;
  path: string;
  query?: Record<string, string>;
  module?: 'masters' | 'people';
  schema: unknown;
  fields: FieldDef[];
  more?: FieldDef[];
  blank?: object;
  columns: Column<T>[];
  nameOf: (row: T) => string;
  search: string;
  register: RegisterKey;
  filters?: ListFilter[];
  /** Off for a list without the active/inactive choice. */
  hasStatus?: boolean;
  pageActions?: ReactNode;
  onRowClick?: (row: T) => void;
}) {
  const { can } = useAuth();
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const suffix = query.kind ? `?kind=${query.kind}` : '';
  const mayEdit = can(`${module}.edit`);
  const add = mayEdit ? (
    <Button size="sm" onClick={() => setEditing('new')}>
      <Plus aria-hidden="true" /> Add {what}
    </Button>
  ) : undefined;
  const actions: Column<T> = {
    key: 'actions',
    header: <span className="sr-only">Actions</span>,
    className: 'w-20 text-right',
    cell: (row): ReactNode => (
      <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
        {mayEdit ? <EditButton name={nameOf(row)} onClick={() => setEditing(row)} /> : null}
        {can(`${module}.delete`) ? <DeleteButton path={`${path}/${row.id}`} name={nameOf(row)} what={what} /> : null}
      </div>
    ),
  };
  const record = editing === 'new' ? null : editing;
  return (
    <>
      <ListPage<T>
        title={title}
        path={path}
        query={query}
        columns={[...columns, actions]}
        filters={hasStatus ? [ACTIVE_FILTER, ...filters] : filters}
        register={register}
        onRowClick={onRowClick}
        actions={
          <>
            {pageActions}
            {add}
          </>
        }
        searchPlaceholder={search}
        empty={{ title: `Nothing in the ${title.toLowerCase()} yet`, action: add }}
      />
      {editing ? (
        <RecordDialog
          title={record ? `Edit ${nameOf(record)}` : `Add ${what}`}
          submitLabel="Save"
          size="lg"
          schema={schema}
          defaults={withStatusText(record ?? ({ isActive: true, ...blank } as unknown as T))}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await (record ? api.put(`${path}/${record.id}${suffix}`, input) : api.post(`${path}${suffix}`, input));
            toast.success('Saved');
          }}
        >
          {(form) => (
            <>
              <FieldGrid form={form} fields={hasStatus ? [...fields, ACTIVE_FIELD] : fields} />
              {more ? (
                <MoreDetails>
                  <FieldGrid form={form} fields={more} />
                </MoreDetails>
              ) : null}
            </>
          )}
        </RecordDialog>
      ) : null}
    </>
  );
}

const place = (p: Party) => [p.city, p.state].filter(Boolean).join(', ');
/** A filter made of the cities or categories already in the list. */
const choices = (known: Party[], key: 'city' | 'category', all: string): ListFilter => ({
  name: key,
  label: all,
  options: [
    { value: '', label: all },
    // "Surat" and "surat" are one choice, as they are for the server.
    ...plain(
      [...new Map(known.flatMap((p) => (p[key] ? [[p[key].toLowerCase(), p[key]] as const] : []))).values()].sort(
        (a, b) => a.localeCompare(b),
      ),
    ),
  ],
});

const STATE_FIELD: FieldDef = {
  name: 'state',
  label: 'State',
  type: 'select',
  placeholder: 'Select state',
  options: GST_STATES.map(([code, name]) => ({ value: name, label: `${code} · ${name}` })),
  keepSaved: true,
};

/** The buyer and supplier form, the same in the Buyer master and behind "+ New" on other forms. */
export const partyFields = (kind: Exclude<PartyKind, 'processor'>): FieldDef[] => [
  { name: 'name', label: `${PARTY_LABELS[kind]} name`, required: true, wide: true },
  { name: 'contactPerson', label: 'Contact person' },
  { name: 'mobile', label: 'Mobile' },
  { name: 'gst', label: 'GST number' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'city', label: 'City' },
  STATE_FIELD,
  // Our purchase orders print these.
  ...(kind === 'supplier'
    ? [
        { name: 'pinCode', label: 'PIN code' },
        { name: 'msme', label: 'MSME number' },
      ]
    : []),
  { name: 'address', label: 'Address', type: 'textarea' },
];

/** Buyers or suppliers: the same names the order, part and QC forms choose from, each linked to its own records. */
function PartyMaster({
  kind,
  known,
  register,
  link,
}: {
  kind: Exclude<PartyKind, 'processor'>;
  known: Party[];
  register: RegisterKey;
  link: { permission: string; header: string; text: string; to: string };
}) {
  const { can } = useAuth();
  const label = PARTY_LABELS[kind];
  return (
    <SimpleMaster<Party>
      title={`${label} master`}
      what={label.toLowerCase()}
      path="/masters/parties"
      query={{ kind, includeInactive: 'true' }}
      schema={partySchema}
      search="Search name, GST, mobile or city"
      register={register}
      filters={[choices(known, 'city', 'All cities')]}
      nameOf={(p) => p.name}
      hasStatus={false}
      fields={partyFields(kind)}
      columns={[
        {
          key: 'name',
          sort: true,
          header: label,
          cell: (p) => (
            <Stacked
              top={
                <>
                  {p.name}
                  {inactiveBadge(p)}
                </>
              }
              sub={p.code}
            />
          ),
        },
        {
          key: 'contact',
          sort: true,
          header: 'Contact',
          cell: (p) => <Stacked top={p.contactPerson ?? '—'} sub={p.mobile} />,
        },
        { key: 'email', sort: true, header: 'Email', cell: (p) => p.email ?? '—', hideBelow: 'lg' },
        { key: 'gst', sort: true, header: 'GST', cell: (p) => p.gst ?? '—', hideBelow: 'md' },
        { key: 'city', sort: true, header: 'Place', cell: (p) => place(p) || '—', hideBelow: 'lg' },
        ...(can(link.permission)
          ? [
              {
                key: 'records',
                header: link.header,
                cell: (p: Party) => (
                  <Link
                    className="font-medium text-primary hover:underline"
                    aria-label={`${link.header} of ${p.name}`}
                    to={`${link.to}?search=${encodeURIComponent(p.name)}`}
                  >
                    {link.text}
                  </Link>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

export const BuyersPage = () => (
  <PartyMaster
    kind="customer"
    known={useLookups().data?.customers ?? []}
    register="buyers"
    link={{ permission: 'orders.view', header: 'Orders', text: 'View orders', to: '/orders' }}
  />
);

export const SuppliersPage = () => (
  <PartyMaster
    kind="supplier"
    known={useLookups().data?.suppliers ?? []}
    register="suppliers"
    link={{
      permission: 'quality.view',
      header: 'Receiving reports',
      text: 'View reports',
      to: '/quality/receiving',
    }}
  />
);

export function ProcessorsPage() {
  const { can } = useAuth();
  const known = useLookups().data?.processors ?? [];
  const [account, setAccount] = useState<AccountOf | null>(null);
  const seesJobwork = can('jobwork.view');
  return (
    <>
      <SimpleMaster<Party>
        title="Processor master"
        what="processor"
        path="/masters/parties"
        query={{ kind: 'processor' }}
        schema={partySchema}
        search="Search name, GST, mobile or city"
        register="processors"
        filters={[choices(known, 'city', 'All cities'), choices(known, 'category', 'All work')]}
        pageActions={
          seesJobwork ? (
            <Button variant="outline" size="sm" onClick={() => setAccount({ id: null, name: 'All processors' })}>
              Day-wise jobwork
            </Button>
          ) : null
        }
        onRowClick={seesJobwork ? setAccount : undefined}
        nameOf={(p) => p.name}
        fields={[
          { name: 'name', label: 'Processor name', required: true, wide: true },
          { name: 'contactPerson', label: 'Contact person' },
          { name: 'mobile', label: 'Mobile' },
          { name: 'gst', label: 'GST number' },
          { name: 'city', label: 'City' },
          { name: 'category', label: 'Processor category', placeholder: 'Plating, heat treatment…', wide: true },
        ]}
        more={[
          { name: 'companyName', label: 'Firm / company', wide: true },
          { name: 'altMobile', label: 'Alternate mobile' },
          { name: 'email', label: 'Email', type: 'email' },
          { name: 'pan', label: 'PAN' },
          STATE_FIELD,
          { name: 'pinCode', label: 'PIN code' },
          { name: 'address', label: 'Address', type: 'textarea' },
          { name: 'remarks', label: 'Remarks', type: 'textarea' },
        ]}
        columns={[
          {
            key: 'name',
            sort: true,
            header: 'Name',
            cell: (p) => (
              <Stacked
                top={
                  <>
                    {p.name}
                    {inactiveBadge(p)}
                  </>
                }
                sub={p.code}
              />
            ),
          },
          {
            key: 'contact',
            sort: true,
            header: 'Contact',
            cell: (p) => <Stacked top={p.contactPerson ?? '—'} sub={p.mobile} />,
          },
          { key: 'gst', sort: true, header: 'GST', cell: (p) => p.gst ?? '—', hideBelow: 'md' },
          { key: 'city', sort: true, header: 'Place', cell: (p) => place(p) || '—', hideBelow: 'lg' },
          {
            key: 'category',
            sort: true,
            header: 'Work done',
            cell: (p) => p.category ?? '—',
            hideBelow: 'lg',
          },
          {
            key: 'balance',
            sort: true,
            header: 'Material with them',
            cell: (p) =>
              p.pendingPcs || p.pendingKgs ? (
                <Link
                  onClick={(e) => e.stopPropagation()}
                  className="font-medium text-primary hover:underline"
                  to={`/jobwork?state=pending&processorId=${p.id}`}
                >
                  {formatNumber(p.pendingPcs ?? 0)} pcs · {formatNumber(p.pendingKgs ?? 0)} kg
                </Link>
              ) : (
                'None'
              ),
          },
        ]}
      />
      {account ? <ProcessorAccount of={account} onClose={() => setAccount(null)} /> : null}
    </>
  );
}

export const MachinesPage = () => (
  <SimpleMaster<Machine>
    title="Machine master"
    what="machine"
    path="/masters/machines"
    register="machines"
    schema={machineSchema}
    search="Search number, name or type"
    nameOf={(m) => m.number}
    fields={[
      { name: 'number', label: 'Machine number', required: true, placeholder: 'CNC-01' },
      { name: 'name', label: 'Machine name', required: true, wide: true },
      { name: 'type', label: 'Type', placeholder: 'CNC, VMC, bending…' },
      { name: 'location', label: 'Location' },
      { name: 'remarks', label: 'Remarks', type: 'textarea' },
    ]}
    columns={[
      {
        key: 'number',
        sort: true,
        header: 'Machine',
        cell: (m) => (
          <Stacked
            top={
              <>
                {m.number}
                {inactiveBadge(m)}
              </>
            }
            sub={m.name}
          />
        ),
      },
      { key: 'type', sort: true, header: 'Type', cell: (m) => m.type ?? '—' },
      { key: 'location', sort: true, header: 'Location', cell: (m) => m.location ?? '—', hideBelow: 'md' },
    ]}
  />
);

export const ProcessesPage = () => (
  <SimpleMaster<Process>
    title="Process master"
    what="process"
    path="/masters/processes"
    register="processes"
    schema={processSchema}
    search="Search processes"
    nameOf={(p) => p.name}
    fields={[
      { name: 'name', label: 'Process name', required: true, wide: true },
      { name: 'category', label: 'Category' },
      { name: 'sequence', label: 'Order in lists', type: 'number' },
      { name: 'description', label: 'Description', type: 'textarea' },
    ]}
    columns={[
      {
        key: 'name',
        sort: true,
        header: 'Process',
        cell: (p) => (
          <Stacked
            top={
              <>
                {p.name}
                {inactiveBadge(p)}
              </>
            }
            sub={p.description}
          />
        ),
      },
      { key: 'category', sort: true, header: 'Category', cell: (p) => p.category ?? '—' },
      { key: 'sequence', sort: true, header: 'Order', cell: (p) => p.sequence, className: 'text-right tabular-nums' },
    ]}
  />
);

export const EmployeesPage = () => (
  <SimpleMaster<Employee>
    title="Employee master"
    what="employee"
    path="/masters/employees"
    register="employees"
    module="people"
    schema={employeeSchema}
    search="Search name, code, department or mobile"
    nameOf={(e) => e.name}
    fields={[
      { name: 'name', label: 'Employee name', required: true, wide: true },
      { name: 'department', label: 'Department', suggestions: plain(DEPARTMENTS) },
      { name: 'designation', label: 'Designation' },
      { name: 'mobile', label: 'Mobile' },
      { name: 'shift', label: 'Shift', type: 'select', placeholder: 'Not set', options: plain(SHIFTS) },
      {
        name: 'shiftHours',
        label: 'Shift hours',
        type: 'number',
        step: 'any',
        hint: 'Full day, for the attendance sheet',
      },
      { name: 'cardNo', label: 'E.C. / A.C. no.', hint: 'As on the attendance sheet' },
    ]}
    more={[
      { name: 'code', label: 'Employee code', hint: 'Left blank, the next number is given' },
      { name: 'joinDate', label: 'Joining date', type: 'date' },
      { name: 'email', label: 'Email', type: 'email', wide: true },
      { name: 'remarks', label: 'Remarks', type: 'textarea' },
    ]}
    columns={[
      {
        key: 'name',
        sort: true,
        header: 'Employee',
        cell: (e) => (
          <Stacked
            top={
              <>
                {e.name}
                {inactiveBadge(e)}
              </>
            }
            sub={e.code}
          />
        ),
      },
      {
        key: 'department',
        sort: true,
        header: 'Department',
        cell: (e) => <Stacked top={e.department ?? '—'} sub={e.designation} />,
      },
      { key: 'mobile', sort: true, header: 'Mobile', cell: (e) => e.mobile ?? '—', hideBelow: 'md' },
      { key: 'shift', sort: true, header: 'Shift', cell: (e) => e.shift ?? '—', hideBelow: 'md' },
      { key: 'joined', sort: true, header: 'Joined', cell: (e) => formatDay(e.joinDate), hideBelow: 'lg' },
    ]}
  />
);
