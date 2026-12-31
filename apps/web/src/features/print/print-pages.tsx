import { useEffect, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileDown } from 'lucide-react';
import type {
  AttendanceRow,
  BuyerOrder,
  Jobwork,
  PaginationMeta,
  ProductionReport,
  Purchase,
  RosterEmployee,
} from '@abvigor/shared';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { formatDay, shopToday } from '../../lib/format';
import { useRecord } from '../../lib/erp';
import { AttendancePaper } from './attendance-sheet';
import { CncFormPaper } from './cnc-form';
import { MasterReportPaper } from './master-report';
import { PurchaseBillPaper, SalesOrderPaper } from './memo';
import { PurchaseOrderPaper } from './purchase-order';
import { RegisterPaper } from './register';

interface Loaded<T> {
  data: T | undefined;
  error: Error | null;
  refetch: () => unknown;
}

/** The paper on screen with a bar to save it. The page title becomes the name of the PDF file. */
function PrintView<T>({
  query,
  title,
  back,
  children,
}: {
  query: Loaded<T>;
  title: (data: T) => string;
  /** Where to go when the page was opened by its address. */
  back: string;
  children: (data: T) => ReactNode;
}) {
  const navigate = useNavigate();
  const { data } = query;
  const name = data === undefined ? null : title(data).replace(/[\\/:*?"<>|]+/g, '-');
  useEffect(() => {
    if (!name) return;
    const before = document.title;
    document.title = name;
    return () => {
      document.title = before;
    };
  }, [name]);
  return (
    <div className="min-h-screen bg-muted">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-card px-4 py-2 print:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}
        >
          <ArrowLeft aria-hidden="true" /> Back
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</h1>
        <Button size="sm" disabled={data === undefined} onClick={() => window.print()}>
          <FileDown aria-hidden="true" /> Save PDF / Print
        </Button>
      </div>
      <main className="overflow-x-auto">
        {query.error ? (
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        ) : data === undefined ? (
          <LoadingSkeleton rows={8} />
        ) : (
          children(data)
        )}
      </main>
    </div>
  );
}

export function PrintOrderPage() {
  const { id } = useParams();
  return (
    <PrintView
      query={useRecord<BuyerOrder>(`/orders/${id}`)}
      title={(o) => `Sales Order ${o.poNo} ${o.customerName}`}
      back={`/orders/${id}`}
    >
      {(o) => <SalesOrderPaper order={o} />}
    </PrintView>
  );
}

export function PrintPurchasePage() {
  const { id } = useParams();
  return (
    <PrintView
      query={useRecord<Purchase>(`/purchases/${id}`)}
      title={(p) => `${p.kind === 'order' ? 'Purchase Order' : 'Purchase Bill'} ${p.number} ${p.supplier.name}`}
      back={`/purchases/${id}`}
    >
      {(p) => (p.kind === 'order' ? <PurchaseOrderPaper order={p} /> : <PurchaseBillPaper bill={p} />)}
    </PrintView>
  );
}

const useMonth = () => {
  const given = useSearchParams()[0].get('month') ?? '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(given) ? given : shopToday().slice(0, 7);
};

/** Everyone marked in the month, one department after the other. Before anyone is marked, all who work here. */
function onSheet(employees: RosterEmployee[], rows: AttendanceRow[]): RosterEmployee[] {
  const marked = new Set(rows.map((r) => r.employeeId));
  return employees
    .filter((e) => (marked.size ? marked.has(e.id) : e.isActive))
    .sort((a, b) => (a.department ?? '\uffff').localeCompare(b.department ?? '\uffff') || a.name.localeCompare(b.name));
}

export function PrintAttendancePage() {
  const month = useMonth();
  const query = useQuery({
    queryKey: ['attendance', month],
    queryFn: async () =>
      (await api.get<{ employees: RosterEmployee[]; rows: AttendanceRow[] }>('/attendance', { month })).data,
  });
  return (
    <PrintView query={query} title={() => `Attendance Sheet ${month}`} back="/attendance">
      {({ employees, rows }) => <AttendancePaper month={month} rows={rows} people={onSheet(employees, rows)} />}
    </PrintView>
  );
}

export function PrintProductionPage() {
  const { id } = useParams();
  return (
    <PrintView
      query={useRecord<ProductionReport>(`/production/${id}`)}
      title={(r) => `Daily Production Master Report ${formatDay(r.date)}`}
      back={`/production/${id}`}
    >
      {(r) => <MasterReportPaper report={r} />}
    </PrintView>
  );
}

export function PrintCncFormPage() {
  return (
    <PrintView
      query={{ data: true, error: null, refetch: () => undefined }}
      title={() => 'Daily Production Report - CNC F PD 04'}
      back="/production"
    >
      {() => <CncFormPaper />}
    </PrintView>
  );
}

/** All challans of the month, however many pages of the list they fill. */
async function challans(month: string, processorId: string): Promise<Jobwork[]> {
  const all: Jobwork[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await api.get<Jobwork[]>('/jobwork', { month, processorId, page, pageSize: 500 });
    all.push(...data);
    if (!data.length || all.length >= ((meta as PaginationMeta | undefined)?.total ?? 0)) return all.reverse();
  }
}

export function PrintRegisterPage() {
  const month = useMonth();
  const processorId = useSearchParams()[0].get('processorId') ?? '';
  const query = useQuery({
    queryKey: ['jobwork', 'register', month, processorId],
    queryFn: () => challans(month, processorId),
  });
  return (
    <PrintView query={query} title={() => `Inward Outward Record ${month}`} back="/jobwork">
      {(rows) =>
        rows.length ? (
          <RegisterPaper rows={rows} />
        ) : (
          <EmptyState title="No jobwork in this month" description="Choose another month on the Jobwork page." />
        )
      }
    </PrintView>
  );
}
