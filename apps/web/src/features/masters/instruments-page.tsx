import { useState } from 'react';
import { Gauge, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  CALIBRATION_RESULTS,
  INSTRUMENT_TYPES,
  calibrationSchema,
  dateField,
  instrumentSchema,
  nextCalibration,
  type Calibration,
  type Instrument,
} from '@abvigor/shared';
import { ACTIVE_FILTER, ListPage, Stacked, StatePill } from '../../components/common/list-page';
import { MoreDetails } from '../../components/common/more-details';
import { FieldGrid, RecordDialog, type FieldDef } from '../../components/common/record-dialog';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { plain, useRecord } from '../../lib/erp';
import { formatDay, shopToday } from '../../lib/format';
import { DeleteButton, EditButton } from './record-actions';

type Pill = Parameters<typeof StatePill>[0]['badge'];

function calibrationPill(i: Instrument): Pill {
  if (i.status === 'under_repair') return ['warning', 'Under repair'];
  if (i.status === 'inactive') return ['neutral', 'Inactive'];
  const pills: Record<Instrument['calibration'], Pill> = {
    valid: ['success', 'In calibration'],
    due_soon: ['warning', 'Due soon'],
    overdue: ['danger', i.type === 'Thread Gauge' ? 'Expired, do not use' : 'Overdue'],
    untracked: ['neutral', 'No calibration'],
  };
  return pills[i.calibration];
}

const UNIT: FieldDef = { name: 'cycleUnit', label: 'Cycle unit', type: 'select', options: plain(['Days', 'Months']) };

export function InstrumentsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Instrument | 'new' | null>(null);
  const [calibrating, setCalibrating] = useState<Instrument | null>(null);
  const record = editing === 'new' ? null : editing;
  const mayEdit = can('masters.edit');
  const add = mayEdit ? (
    <Button size="sm" onClick={() => setEditing('new')}>
      <Plus aria-hidden="true" /> Add instrument
    </Button>
  ) : undefined;
  return (
    <>
      <ListPage<Instrument>
        title="Instrument master"
        description="Earliest calibration first. Expired thread gauges cannot be used on reports."
        path="/masters/instruments"
        register="instruments"
        filters={[ACTIVE_FILTER]}
        actions={add}
        searchPlaceholder="Search ID, name or serial no."
        empty={{ title: 'No instruments yet', action: add }}
        columns={[
          { key: 'code', sort: true, header: 'Instrument', cell: (i) => <Stacked top={i.code} sub={i.name} /> },
          {
            key: 'type',
            sort: true,
            header: 'Category',
            cell: (i) => (
              <Stacked top={i.type} sub={[i.gaugeType, i.threadSpec, i.range].filter(Boolean).join(' · ')} />
            ),
          },
          {
            key: 'location',
            sort: true,
            header: 'Kept with',
            cell: (i) => i.custodian ?? i.location ?? '—',
            hideBelow: 'lg',
          },
          {
            key: 'last',
            sort: true,
            header: 'Last calibrated',
            cell: (i) => formatDay(i.lastCalibrated),
            hideBelow: 'md',
          },
          { key: 'due', sort: true, header: 'Next due', cell: (i) => formatDay(i.nextDue) },
          { key: 'state', sort: true, header: 'Status', cell: (i) => <StatePill badge={calibrationPill(i)} /> },
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            className: 'text-right',
            cell: (i) => (
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => setCalibrating(i)}>
                  <Gauge aria-hidden="true" /> Calibration
                </Button>
                {mayEdit ? <EditButton name={i.code} onClick={() => setEditing(i)} /> : null}
                {can('masters.delete') ? (
                  <DeleteButton
                    path={`/masters/instruments/${i.id}`}
                    name={i.code}
                    what="instrument"
                    note="Its calibration history is deleted too. If it was used on reports, mark it inactive instead."
                  />
                ) : null}
              </div>
            ),
          },
        ]}
      />
      {editing ? (
        <RecordDialog
          title={record ? `Edit ${record.code}` : 'Add instrument'}
          submitLabel="Save"
          size="lg"
          schema={instrumentSchema}
          defaults={
            record ?? {
              type: 'Vernier Caliper',
              status: 'active',
              cycle: 365,
              cycleUnit: 'Days',
              lastCalibration: { date: '', certificateNo: '', lab: '', result: 'PASS', receivedBy: '' },
            }
          }
          description={
            record
              ? `Last calibrated ${formatDay(record.lastCalibrated)}, next due ${formatDay(record.nextDue)}. Use Calibration in the list to record a new one.`
              : undefined
          }
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await (record
              ? api.put(`/masters/instruments/${record.id}`, input)
              : api.post('/masters/instruments', input));
            toast.success('Saved');
          }}
        >
          {(form) => {
            const thread = form.watch('type') === 'Thread Gauge';
            return (
              <>
                <FieldGrid
                  form={form}
                  fields={[
                    { name: 'code', label: 'Instrument ID', required: true, placeholder: 'VC-01' },
                    { name: 'name', label: 'Instrument name', required: true, wide: true },
                    { name: 'type', label: 'Category', type: 'select', options: plain(INSTRUMENT_TYPES) },
                    ...(thread
                      ? [
                          {
                            name: 'gaugeType',
                            label: 'Gauge type',
                            type: 'select' as const,
                            placeholder: 'Select',
                            options: plain(['GO', 'NO-GO', 'BOTH']),
                            required: true,
                          },
                          { name: 'threadSpec', label: 'Thread specification', required: true, wide: true },
                          { name: 'gaugeIdNo', label: 'Gauge identification no.', required: true },
                          { name: 'manufacturer', label: 'Make', required: true },
                        ]
                      : []),
                    { name: 'cycle', label: 'Calibrate every', type: 'number', required: thread },
                    UNIT,
                    { name: 'serialNo', label: 'Serial number' },
                    {
                      name: 'status',
                      label: 'Status',
                      type: 'select',
                      options: [
                        { value: 'active', label: 'Active' },
                        { value: 'under_repair', label: 'Under repair' },
                        { value: 'inactive', label: 'Inactive' },
                      ],
                    },
                  ]}
                />
                {record ? null : (
                  <MoreDetails label="Last calibration">
                    <FieldGrid
                      form={form}
                      fields={[
                        { name: 'lastCalibration.date', label: 'Last calibration date', type: 'date' },
                        { name: 'lastCalibration.certificateNo', label: 'Certificate no.' },
                        { name: 'lastCalibration.lab', label: thread ? 'Calibration agency' : 'Calibration lab' },
                        {
                          name: 'lastCalibration.result',
                          label: 'Latest result',
                          type: 'select',
                          options: plain(CALIBRATION_RESULTS),
                        },
                        { name: 'lastCalibration.receivedBy', label: 'Instrument received by' },
                      ]}
                    />
                  </MoreDetails>
                )}
                <MoreDetails>
                  <FieldGrid
                    form={form}
                    fields={[
                      { name: 'range', label: 'Range', placeholder: '0–150 mm' },
                      { name: 'leastCount', label: 'Least count', placeholder: '0.01 mm' },
                      ...(thread ? [] : [{ name: 'manufacturer', label: 'Make' }]),
                      { name: 'model', label: 'Model' },
                      { name: 'location', label: 'Location' },
                      { name: 'custodian', label: 'Custodian' },
                      { name: 'remarks', label: 'Remarks', type: 'textarea' },
                    ]}
                  />
                </MoreDetails>
              </>
            );
          }}
        </RecordDialog>
      ) : null}
      {calibrating ? (
        <CalibrationDialog instrument={calibrating} mayEdit={mayEdit} onClose={() => setCalibrating(null)} />
      ) : null}
    </>
  );
}

function CalibrationDialog({
  instrument,
  mayEdit,
  onClose,
}: {
  instrument: Instrument;
  mayEdit: boolean;
  onClose: () => void;
}) {
  const history = useRecord<Calibration[]>(`/masters/instruments/${instrument.id}/calibrations`);
  return (
    <RecordDialog
      title={`Calibration of ${instrument.code}`}
      description={
        instrument.cycle
          ? `Every ${instrument.cycle} ${instrument.cycleUnit.toLowerCase()}. The next date is worked out for you.`
          : 'Set how often it is calibrated on the instrument to get a next due date.'
      }
      submitLabel={mayEdit ? 'Record calibration' : 'Close'}
      size="lg"
      schema={calibrationSchema}
      defaults={{ date: shopToday(), result: 'PASS' }}
      onClose={onClose}
      onSave={async (input) => {
        if (!mayEdit) return;
        await api.post(`/masters/instruments/${instrument.id}/calibrations`, input);
        toast.success('Calibration recorded');
      }}
    >
      {(form) => (
        <>
          {mayEdit ? (
            <FieldGrid
              form={form}
              fields={[
                { name: 'date', label: 'Calibrated on', type: 'date', required: true },
                { name: 'result', label: 'Result', type: 'select', options: plain(CALIBRATION_RESULTS) },
                { name: 'certificateNo', label: 'Certificate no.', required: true },
                { name: 'lab', label: 'Lab', required: true },
                { name: 'receivedBy', label: 'Received by' },
                { name: 'notes', label: 'Notes', type: 'textarea' },
              ]}
            />
          ) : null}
          {mayEdit && instrument.cycle && dateField.safeParse(form.watch('date')).success ? (
            <p className="mt-3 text-sm">
              Next due:{' '}
              <span className="font-semibold">
                {form.watch('result') === 'FAIL'
                  ? 'not until it passes'
                  : formatDay(nextCalibration(String(form.watch('date')), instrument.cycle, instrument.cycleUnit))}
              </span>
            </p>
          ) : null}
          <h3 className="mb-1 mt-4 text-sm font-semibold">History</h3>
          {history.data?.length ? (
            <ul className="divide-y divide-border text-sm">
              {history.data.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    {formatDay(c.date)} · {c.lab} · {c.certificateNo}
                    {c.notes ? <span className="block text-xs text-muted-foreground">{c.notes}</span> : null}
                  </span>
                  <span className="text-right text-muted-foreground">
                    {c.result} · next {formatDay(c.nextDue)}
                    {c.receivedBy ? <span className="block text-xs">Received by {c.receivedBy}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {history.isPending ? 'Loading…' : 'No calibration recorded yet.'}
            </p>
          )}
        </>
      )}
    </RecordDialog>
  );
}
