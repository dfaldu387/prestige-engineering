import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import {
  INSPECTIONS,
  INSPECTION_KINDS,
  INSPECTION_STATUSES,
  type InspectionKind,
  type InspectionListItem,
} from '@abvigor/shared';
import { ListPage, type ListFilter } from '../../components/common/list-page';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/use-auth';
import { QC_BADGE } from '../../lib/erp';
import { NotFoundPage } from '../errors/error-pages';
import { INSPECTION_COLUMNS } from './inspection-columns';

export const isKind = (kind: string | undefined): kind is InspectionKind =>
  (INSPECTION_KINDS as readonly string[]).includes(kind ?? '');

const RESULT: ListFilter = {
  name: 'status',
  label: 'Result',
  options: [
    { value: '', label: 'All results' },
    ...INSPECTION_STATUSES.map((s) => ({ value: s, label: QC_BADGE[s][1] })),
  ],
};

export function InspectionsPage() {
  const { kind } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  if (!isKind(kind)) return <NotFoundPage />;
  const info = INSPECTIONS[kind];
  const add = can('quality.edit') ? (
    <Button size="sm" onClick={() => navigate(`/quality/${kind}/new`)}>
      <Plus aria-hidden="true" /> New report
    </Button>
  ) : undefined;
  return (
    <ListPage<InspectionListItem>
      key={kind}
      title={info.title}
      description={info.formNo}
      path="/inspections"
      register={kind}
      query={{ kind }}
      filters={[RESULT]}
      actions={add}
      searchPlaceholder="Search report, job, part or heat"
      empty={{ title: 'No reports yet', action: add }}
      onRowClick={(r) => navigate(`/quality/${kind}/${r.id}`)}
      columns={INSPECTION_COLUMNS}
    />
  );
}
