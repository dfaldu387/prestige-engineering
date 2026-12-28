import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Columns3, List, Plus } from 'lucide-react';
import { JOB_STATUSES, STAGES, STAGE_LABELS, type JobListItem } from '@abvigor/shared';
import { ListPage } from '../../components/common/list-page';
import { PageHeader } from '../../components/common/page-header';
import { ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { JOB_BADGE, useOpenJobs } from '../../lib/erp';
import { formatDay, formatNumber } from '../../lib/format';
import { cn } from '../../lib/utils';
import { JobDialog } from './job-dialog';
import { JOB_COLUMNS } from './job-table';

export function JobsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const board = params.get('view') === 'board';
  const actions = (
    <>
      <Button variant="outline" size="sm" onClick={() => setParams(board ? {} : { view: 'board' })}>
        {board ? <List aria-hidden="true" /> : <Columns3 aria-hidden="true" />}
        {board ? 'List' : 'Board'}
      </Button>
      {can('jobs.edit') ? (
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> New job card
        </Button>
      ) : null}
    </>
  );
  return (
    <>
      {board ? (
        <Board actions={actions} />
      ) : (
        <ListPage<JobListItem>
          title="Job cards"
          path="/jobs"
          register="jobs"
          actions={actions}
          columns={JOB_COLUMNS}
          onRowClick={(j) => navigate(`/jobs/${j.id}`)}
          searchPlaceholder="Search job, part, buyer, PO or heat"
          filters={[
            {
              name: 'status',
              label: 'Status',
              options: [
                { value: '', label: 'All statuses' },
                ...JOB_STATUSES.map((s) => ({ value: s, label: JOB_BADGE[s][1] })),
              ],
            },
            {
              name: 'stage',
              label: 'Waiting at',
              options: [
                { value: '', label: 'Any stage' },
                ...STAGES.map((s) => ({ value: s, label: `At ${STAGE_LABELS[s]}` })),
              ],
            },
          ]}
          empty={{ title: 'No job cards yet', description: 'Raise one from a buyer order, or here for stock.' }}
        />
      )}
      {adding ? (
        <JobDialog job={null} onClose={() => setAdding(false)} onSaved={(id) => navigate(`/jobs/${id}`)} />
      ) : null}
    </>
  );
}

/** Every open job in the column of the stage it waits at, most urgent first. */
function Board({ actions }: { actions: ReactNode }) {
  const jobs = useOpenJobs();
  return (
    <div className="space-y-3">
      <PageHeader title="Job board" description="Open job cards by the stage they wait at" actions={actions} />
      {jobs.isError ? (
        <ErrorState message={jobs.error.message} onRetry={() => void jobs.refetch()} />
      ) : !jobs.data ? (
        <LoadingSkeleton />
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {STAGES.map((stage) => {
            const here = jobs.data.filter((j) => j.current === stage);
            return (
              <section
                key={stage}
                aria-label={STAGE_LABELS[stage]}
                className="w-52 shrink-0 flex-1 rounded-lg bg-muted p-2"
              >
                <h2 className="mb-2 flex justify-between px-1 text-sm font-semibold">
                  {STAGE_LABELS[stage]} <span className="text-muted-foreground">{here.length}</span>
                </h2>
                <ul className="space-y-2">
                  {here.map((j) => (
                    <li key={j.id}>
                      <Link
                        to={`/jobs/${j.id}`}
                        className="block rounded-md border border-border bg-card p-2.5 text-xs shadow-panel hover:border-primary/50"
                      >
                        <span className="flex justify-between gap-2 text-sm font-semibold">
                          {j.partNo} <span className="tabular-nums">{formatNumber(j.qty)}</span>
                        </span>
                        <span className="block text-muted-foreground">
                          {j.jobNo} · {j.customerName ?? 'Stock'}
                        </span>
                        <span
                          className={cn(
                            'mt-1 block',
                            j.late ? 'font-medium text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {j.dueDate ? `${j.late ? 'Late, due' : 'Due'} ${formatDay(j.dueDate)}` : 'No due date'}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
