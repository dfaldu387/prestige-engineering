import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { productionTotals, type ProductionReport } from '@abvigor/shared';
import { Facts } from '../../components/common/more-details';
import { PageHeader } from '../../components/common/page-header';
import { PdfButton } from '../../components/common/pdf-button';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { useRecord } from '../../lib/erp';
import { exportProduction, type ProductionDraft } from '../../lib/excel/production';
import { formatDay, formatNumber } from '../../lib/format';
import { DeleteButton } from '../masters/record-actions';
import { ProductionForm } from './production-form';
import { ProductionSheet, percent } from './production-sheet';

export function NewProductionPage() {
  const navigate = useNavigate();
  const draft = (useLocation().state as { draft?: ProductionDraft } | null)?.draft;
  return (
    <div className="space-y-3">
      <PageHeader
        title="New production report"
        description={
          draft
            ? `Read ${draft.runs.length} machine runs from the Excel file. Check them, then save.`
            : 'Daily production master report of the CNC machines'
        }
      />
      <ProductionForm
        report={null}
        draft={draft}
        onSaved={(r) => navigate(`/production/${r.id}`, { replace: true })}
        onCancel={() => navigate('/production')}
      />
    </div>
  );
}

export function ProductionReportPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const query = useRecord<ProductionReport>(`/production/${id}`);
  const excel = useMutation({
    mutationFn: exportProduction,
    onError: (err) => toast.error(err.message),
  });
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingSkeleton rows={8} />;
  const r = query.data;
  const total = productionTotals(r.runs);
  return (
    <div className="space-y-3">
      <PageHeader
        title={`Production report ${formatDay(r.date)}`}
        actions={
          editing ? undefined : (
            <>
              <PdfButton to={`/print/production/${r.id}`} />
              <Button variant="outline" size="sm" loading={excel.isPending} onClick={() => excel.mutate(r)}>
                <FileSpreadsheet aria-hidden="true" /> Excel
              </Button>
              {can('production.edit') ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden="true" /> Edit
                </Button>
              ) : null}
              {can('production.delete') ? (
                <DeleteButton
                  iconOnly={false}
                  path={`/production/${r.id}`}
                  name={`Production report ${formatDay(r.date)}`}
                  what="report"
                  onDeleted={() => navigate('/production', { replace: true })}
                />
              ) : null}
            </>
          )
        }
      />
      {editing ? (
        <ProductionForm report={r} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <Card className="print:hidden">
            <Facts
              items={[
                ['Actual production', formatNumber(total.actual)],
                ['100% production', formatNumber(Math.round(total.target))],
                ['Production in %', total.rate === null ? null : percent(total.rate)],
                ['Machine hours', total.hours.toFixed(2)],
                ['OT hours', total.otHours.toFixed(2)],
              ]}
            />
          </Card>
          <Card className="overflow-hidden">
            <ProductionSheet report={r} />
          </Card>
          <Link to="/production" className="inline-block text-sm text-primary hover:underline print:hidden">
            Back to production reports
          </Link>
        </>
      )}
    </div>
  );
}
