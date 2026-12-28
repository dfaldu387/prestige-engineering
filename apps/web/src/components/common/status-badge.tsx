import { Badge } from '../ui/badge';

export function StatusBadge({ status }: { status: 'active' | 'inactive' | string }) {
  const active = status === 'active';
  return (
    <Badge tone={active ? 'success' : 'neutral'}>
      <span
        className={active ? 'size-1.5 rounded-full bg-emerald-600' : 'size-1.5 rounded-full bg-slate-400'}
        aria-hidden="true"
      />
      {active ? 'Active' : 'Inactive'}
    </Badge>
  );
}

export function RoleStatusBadge({ isActive }: { isActive: boolean }) {
  return <Badge tone={isActive ? 'primary' : 'neutral'}>{isActive ? 'Active' : 'Inactive'}</Badge>;
}
