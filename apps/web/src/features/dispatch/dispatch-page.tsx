import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import type { Dispatch, JobListItem } from '@abvigor/shared';
import { ListPage } from '../../components/common/list-page';
import { Button } from '../../components/ui/button';
import { Card, CardHeader, CardTitle } from '../../components/ui/card';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { formatNumber } from '../../lib/format';
import { DeleteButton, EditButton } from '../masters/record-actions';
import { DispatchDialog, DispatchEditDialog } from './dispatch-dialog';
import { DISPATCH_COLUMNS } from './dispatch-table';

export function DispatchPage() {
  const { can } = useAuth();
  const [sending, setSending] = useState<JobListItem | null>(null);
  const [editing, setEditing] = useState<Dispatch | null>(null);
  const ready = useQuery({
    queryKey: ['dispatches', 'ready'],
    queryFn: async () => (await api.get<JobListItem[]>('/dispatches/ready')).data,
  });
  return (
    <>
      <ListPage<Dispatch>
        title="Dispatch"
        path="/dispatches"
        register="dispatch"
        searchPlaceholder="Search invoice, PO, buyer or part"
        empty={{ title: 'Nothing dispatched yet', description: 'Goods can go out once they pass final inspection.' }}
        columns={[
          ...DISPATCH_COLUMNS,
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            className: 'text-right',
            cell: (d) => (
              <div className="flex justify-end">
                {can('dispatch.edit') ? <EditButton name={d.invoiceNo} onClick={() => setEditing(d)} /> : null}
                {can('dispatch.delete') ? (
                  <DeleteButton
                    path={`/dispatches/${d.id}`}
                    name={`${d.invoiceNo} (${formatNumber(d.qty)} pcs)`}
                    what="dispatch"
                    note="The pieces become ready to dispatch again."
                  />
                ) : null}
              </div>
            ),
          },
        ]}
      >
        <Card>
          <CardHeader>
            <CardTitle>Ready to go</CardTitle>
          </CardHeader>
          {ready.data?.length ? (
            <ul className="divide-y divide-border border-t border-border">
              {ready.data.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span>
                    <span className="font-semibold">{formatNumber(j.accepted - j.dispatched)} pcs</span> {j.partNo} ·{' '}
                    {j.customerName ?? 'Stock'}{' '}
                    <span className="text-muted-foreground">
                      {j.jobNo}
                      {j.poNo ? ` · PO ${j.poNo}` : ''}
                    </span>
                  </span>
                  {can('dispatch.edit') ? (
                    <Button size="sm" onClick={() => setSending(j)}>
                      <Truck aria-hidden="true" /> Dispatch
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 pb-4 text-sm text-muted-foreground">
              {ready.isError ? ready.error.message : ready.isPending ? 'Loading…' : 'No passed goods are waiting.'}
            </p>
          )}
        </Card>
      </ListPage>
      {sending ? <DispatchDialog job={sending} onClose={() => setSending(null)} /> : null}
      {editing ? <DispatchEditDialog record={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
