import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import {
  ATTENDANCE_CODES,
  ATTENDANCE_LABELS,
  type AttendanceCode,
  type AttendanceRow,
  type RosterEmployee,
} from '@abvigor/shared';
import { PdfButton } from '../../components/common/pdf-button';
import { PageHeader } from '../../components/common/page-header';
import { SearchInput } from '../../components/common/search-input';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { exportAttendance } from '../../lib/excel/reports';
import { addDays, formatNumber, shopToday } from '../../lib/format';
import { cn } from '../../lib/utils';

interface Month {
  employees: RosterEmployee[];
  rows: AttendanceRow[];
}
interface Entry {
  status: AttendanceCode | null;
  ot1: string;
  ot2: string;
  tiffin: boolean;
}
const BLANK: Entry = { status: null, ot1: '', ot2: '', tiffin: false };
const toEntry = (r: AttendanceRow | undefined): Entry =>
  r ? { status: r.status, ot1: r.ot1?.toString() ?? '', ot2: r.ot2?.toString() ?? '', tiffin: r.tiffin } : BLANK;

const COLOR: Record<AttendanceCode, string> = {
  P: 'bg-emerald-600 text-white',
  A: 'bg-red-600 text-white',
  L: 'bg-amber-600 text-white',
  HD: 'bg-sky-700 text-white',
};

export function AttendancePage() {
  const [day, setDay] = useState(shopToday());
  const [view, setView] = useState<'day' | 'month'>('day');
  const month = day.slice(0, 7);
  const query = useQuery({
    queryKey: ['attendance', month],
    queryFn: async () => (await api.get<Month>('/attendance', { month })).data,
  });
  const excel = useMutation({
    mutationFn: (m: Month) => exportAttendance(month, m.employees, m.rows),
    onSuccess: (left) => {
      if (left.length)
        toast.warning(
          `The workbook has no free line for ${left.map((e) => e.name).join(', ')}. Add them in Excel by hand.`,
        );
    },
    onError: (err) => toast.error(err.message),
  });
  const data = query.data;
  // Everyone who works here, plus those who left but worked in this month.
  const people = data?.employees.filter((e) => e.isActive || data.rows.some((r) => r.employeeId === e.id)) ?? [];
  return (
    <div className="space-y-3">
      <PageHeader
        title="Attendance"
        description="P present, A absent, L leave, HD half day"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setView(view === 'day' ? 'month' : 'day')}>
              {view === 'day' ? 'Month sheet' : 'Mark a day'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!data}
              loading={excel.isPending}
              onClick={() => data && excel.mutate(data)}
            >
              <FileSpreadsheet aria-hidden="true" /> Excel
            </Button>
            <PdfButton to={`/print/attendance?month=${month}`} label="Month PDF" />
          </>
        }
      />
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="icon" aria-label="Day before" onClick={() => setDay(addDays(day, -1))}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Input
          type="date"
          aria-label="Date"
          className="w-40"
          required
          max={shopToday()}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Next day"
          disabled={day >= shopToday()}
          onClick={() => setDay(addDays(day, 1))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : !data ? (
        <LoadingSkeleton rows={8} />
      ) : people.length === 0 ? (
        <EmptyState title="No employees yet" description="Add them in the Employee master." />
      ) : view === 'month' ? (
        <MonthSheet month={month} people={people} rows={data.rows} />
      ) : (
        <DaySheet
          key={`${day}-${query.dataUpdatedAt}`}
          day={day}
          people={people}
          rows={data.rows.filter((r) => r.date === day)}
        />
      )}
    </div>
  );
}

function DaySheet({ day, people, rows }: { day: string; people: RosterEmployee[]; rows: AttendanceRow[] }) {
  const { can } = useAuth();
  const client = useQueryClient();
  const mayEdit = can('people.edit');
  const [search, setSearch] = useState('');
  const [changed, setChanged] = useState<Record<string, Entry>>({});
  const entryOf = (id: string) => changed[id] ?? toEntry(rows.find((r) => r.employeeId === id));
  const set = (id: string, patch: Partial<Entry>) => setChanged((c) => ({ ...c, [id]: { ...entryOf(id), ...patch } }));
  const save = useMutation({
    mutationFn: () =>
      api.put('/attendance', {
        date: day,
        rows: Object.entries(changed).map(([employeeId, e]) => ({ employeeId, ...e })),
      }),
    onSuccess: () => {
      toast.success('Attendance saved');
      void client.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error(err.message),
  });
  const term = search.trim().toLowerCase();
  const shown = people.filter((p) => `${p.name} ${p.code} ${p.department ?? ''}`.toLowerCase().includes(term));
  const unmarked = people.filter((p) => p.isActive && !entryOf(p.id).status);
  const dirty = Object.keys(changed).length;
  const count = (code: AttendanceCode) => people.filter((p) => entryOf(p.id).status === code).length;
  const markRest = () =>
    setChanged((c) => ({
      ...c,
      ...Object.fromEntries(unmarked.map((p) => [p.id, { ...entryOf(p.id), status: 'P' as const }])),
    }));
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-2.5">
        <SearchInput value={search} onChange={setSearch} placeholder="Search employee" label="Search employee" />
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {ATTENDANCE_CODES.map((c) => `${ATTENDANCE_LABELS[c]} ${count(c)}`).join(' · ')} · Not marked{' '}
          {unmarked.length}
        </p>
        {mayEdit && unmarked.length ? (
          <Button variant="outline" size="sm" className="ml-auto" onClick={markRest}>
            Mark the rest present
          </Button>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <caption className="sr-only">Attendance of the day</caption>
          <thead className="border-b border-border bg-muted/70 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">Employee</th>
              <th className="px-3 font-semibold">Attendance</th>
              <th className="px-2 font-semibold">OT 1 (hrs)</th>
              <th className="px-2 font-semibold">OT 2 (hrs)</th>
              <th className="px-2 font-semibold">Tiffin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((p) => {
              const e = entryOf(p.id);
              return (
                <tr key={p.id} className={cn(changed[p.id] && 'bg-accent/50')}>
                  <td className="px-3 py-1.5">
                    <span className="font-medium">{p.name}</span>{' '}
                    <span className="text-xs text-muted-foreground">{p.department ?? p.code}</span>
                  </td>
                  <td className="px-3">
                    <div role="group" aria-label={`Attendance of ${p.name}`} className="flex gap-1">
                      {ATTENDANCE_CODES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          disabled={!mayEdit}
                          aria-pressed={e.status === c}
                          title={ATTENDANCE_LABELS[c]}
                          onClick={() => set(p.id, { status: e.status === c ? null : c })}
                          className={cn(
                            'h-7 w-9 rounded border border-input text-xs font-semibold',
                            e.status === c ? COLOR[c] : 'bg-card text-muted-foreground hover:bg-muted',
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </td>
                  {(['ot1', 'ot2'] as const).map((k) => (
                    <td key={k} className="px-2">
                      <Input
                        type="number"
                        min={0}
                        max={24}
                        step={0.25}
                        className="w-20"
                        disabled={!mayEdit}
                        aria-label={`${k === 'ot1' ? 'Overtime 1' : 'Overtime 2'} of ${p.name}`}
                        value={e[k]}
                        onChange={(x) => set(p.id, { [k]: x.target.value })}
                      />
                    </td>
                  ))}
                  <td className="px-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      disabled={!mayEdit}
                      aria-label={`Tiffin for ${p.name}`}
                      checked={e.tiffin}
                      onChange={(x) => set(p.id, { tiffin: x.target.checked })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {dirty ? (
        <div className="sticky bottom-0 flex print:hidden items-center justify-end gap-2 border-t border-border bg-card p-2.5">
          <span className="mr-auto text-sm text-muted-foreground">{dirty} changed, not saved yet</span>
          <Button variant="outline" size="sm" onClick={() => setChanged({})}>
            Undo
          </Button>
          <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
            Save attendance
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function MonthSheet({ month, people, rows }: { month: string; people: RosterEmployee[]; rows: AttendanceRow[] }) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => i + 1);
  const at = new Map(rows.map((r) => [`${r.employeeId}|${Number(r.date.slice(8))}`, r]));
  return (
    <Card className="overflow-x-auto">
      <table className="text-xs">
        <caption className="sr-only">Attendance of the month</caption>
        <thead className="border-b border-border bg-muted/70 text-muted-foreground">
          <tr>
            <th className="sticky left-0 bg-muted px-3 py-2 text-left font-semibold">Employee</th>
            {days.map((d) => (
              <th key={d} className="w-7 text-center font-semibold">
                {d}
              </th>
            ))}
            {['Present', 'OT hrs', 'Tiffin'].map((h) => (
              <th key={h} className="px-2 text-right font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {people.map((p) => {
            const mine = rows.filter((r) => r.employeeId === p.id);
            const present = mine.reduce((n, r) => n + (r.status === 'P' ? 1 : r.status === 'HD' ? 0.5 : 0), 0);
            const ot = mine.reduce((n, r) => n + (r.ot1 ?? 0) + (r.ot2 ?? 0), 0);
            return (
              <tr key={p.id}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-3 py-1.5 text-left font-medium">
                  {p.name}
                </th>
                {days.map((d) => {
                  const s = at.get(`${p.id}|${d}`)?.status;
                  return (
                    <td key={d} className="p-0.5 text-center">
                      {s ? <span className={cn('block rounded font-semibold', COLOR[s])}>{s}</span> : null}
                    </td>
                  );
                })}
                <td className="px-2 text-right tabular-nums">{formatNumber(present)}</td>
                <td className="px-2 text-right tabular-nums">{formatNumber(ot)}</td>
                <td className="px-2 text-right tabular-nums">{mine.filter((r) => r.tiffin).length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
