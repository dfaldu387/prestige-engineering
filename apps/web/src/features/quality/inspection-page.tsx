import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { INSPECTIONS, type Inspection, type InspectionKind, type Job } from '@abvigor/shared';
import { StatePill } from '../../components/common/list-page';
import { PageHeader } from '../../components/common/page-header';
import { PrintButton } from '../../components/common/print-button';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { QC_BADGE, useLookups, useOpenJobs, useRecord } from '../../lib/erp';
import { exportInspection } from '../../lib/excel/reports';
import { NotFoundPage } from '../errors/error-pages';
import { DeleteButton } from '../masters/record-actions';
import { InspectionForm } from './inspection-form';
import { isKind } from './inspections-page';

/** One report: a new one, a saved one to read, or a saved one being corrected. */
export function InspectionPage() {
  const { kind, id } = useParams();
  if (!isKind(kind)) return <NotFoundPage />;
  return <Report key={`${kind}/${id ?? 'new'}`} kind={kind} id={id ?? null} />;
}

function Report({ kind, id }: { kind: InspectionKind; id: string | null }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const jobId = id ? null : params.get('job');
  const [editing, setEditing] = useState(false);
  const lookups = useLookups();
  const jobs = useOpenJobs(can('jobs.view'));
  const saved = useRecord<Inspection>(id ? `/inspections/${id}` : null);
  const job = useRecord<Job>(jobId ? `/jobs/${jobId}` : null);
  const excel = useMutation({
    mutationFn: (r: Inspection) => exportInspection(r),
    onError: (err) => toast.error(err.message),
  });
  const failed = saved.error ?? job.error ?? lookups.error;
  if (failed) return <ErrorState message={failed.message} />;
  if (!lookups.data || (id && !saved.data) || (jobId && !job.data) || jobs.isLoading)
    return <LoadingSkeleton rows={8} />;
  const info = INSPECTIONS[kind];
  const r = saved.data ?? null;
  return (
    <div className="space-y-3">
      <PageHeader
        title={r ? `${info.title} ${r.reportNo}` : `New ${info.title.toLowerCase()}`}
        description={info.formNo}
        actions={
          r ? (
            <>
              <StatePill badge={QC_BADGE[r.status]} />
              <PrintButton />
              <Button variant="outline" size="sm" loading={excel.isPending} onClick={() => excel.mutate(r)}>
                <FileSpreadsheet aria-hidden="true" /> Excel
              </Button>
              {can('quality.edit') && !editing ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden="true" /> Edit
                </Button>
              ) : null}
              {can('quality.delete') ? (
                <DeleteButton
                  iconOnly={false}
                  path={`/inspections/${r.id}`}
                  name={r.reportNo}
                  what="report"
                  onDeleted={() => navigate(`/quality/${kind}`, { replace: true })}
                />
              ) : null}
            </>
          ) : undefined
        }
      />
      {r?.jobId ? (
        <Link to={`/jobs/${r.jobId}`} className="inline-block text-sm text-primary hover:underline">
          Job card {r.jobNo}
        </Link>
      ) : null}
      <InspectionForm
        key={editing ? 'edit' : (saved.dataUpdatedAt ?? 0)}
        kind={kind}
        report={r}
        job={job.data ?? null}
        openJobs={jobs.data ?? []}
        lookups={lookups.data}
        readOnly={Boolean(r) && !editing}
        onCancel={() => (r ? setEditing(false) : navigate(-1))}
        onSaved={(x) => {
          setEditing(false);
          // From a job card, go back to it: the next stage is waiting there.
          navigate(jobId ? `/jobs/${jobId}` : `/quality/${kind}/${x.id}`, { replace: true });
        }}
      />
    </div>
  );
}
