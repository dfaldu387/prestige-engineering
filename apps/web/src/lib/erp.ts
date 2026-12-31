import { useQuery } from '@tanstack/react-query';
import {
  INSPECTION_STATUS_LABELS,
  type InspectionStatus,
  type JobListItem,
  type JobStatus,
  type Lookups,
  type PurchaseOrderState,
  type OrderState,
} from '@abvigor/shared';
import type { FieldDef } from '../components/common/record-dialog';
import { api } from './api';

/** Active masters for drop-downs, shared by every form. */
export function useLookups() {
  return useQuery({
    queryKey: ['lookups'],
    queryFn: async () => (await api.get<Lookups>('/masters/lookups')).data,
    staleTime: 60_000,
    // Records are often added in another tab while a form is open.
    refetchOnWindowFocus: 'always',
  });
}

export const useRecord = <T>(path: string | null) =>
  useQuery({
    queryKey: ['record', path],
    queryFn: async () => (await api.get<T>(path!)).data,
    enabled: path !== null,
  });

/** Job cards that can still take reports, jobwork or dispatches. */
export const useOpenJobs = (enabled = true) =>
  useQuery({
    queryKey: ['jobs', 'open'],
    queryFn: async () => (await api.get<JobListItem[]>('/jobs', { status: 'open', pageSize: 500 })).data,
    enabled,
  });

export type Option = NonNullable<FieldDef['options']>[number];
type Named = { id: string; name: string };
export const byName = (list: Named[] = []): Option[] => list.map((x) => ({ value: x.id, label: x.name }));
export const partOptions = (list: Lookups['parts'] = []): Option[] =>
  list.map((p) => ({ value: p.id, label: `${p.partNo} · ${p.name}` }));
export const machineOptions = (list: Lookups['machines'] = []): Option[] =>
  list.map((m) => ({ value: m.id, label: `${m.number} · ${m.name}` }));
export const plain = (list: readonly string[]): Option[] => list.map((x) => ({ value: x, label: x }));

/** Keeps a saved choice on the form after its master was made inactive and left the drop-down. */
export const withSaved = (options: Option[], value: string | null | undefined, label: string | null | undefined) =>
  value && !options.some((o) => o.value === value) ? [{ value, label: label ?? 'Saved value' }, ...options] : options;

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
export const ORDER_BADGE: Record<OrderState, [Tone, string]> = {
  open: ['neutral', 'Open'],
  partial: ['warning', 'Partial'],
  completed: ['success', 'Completed'],
  over: ['danger', 'Over invoiced'],
  cancelled: ['danger', 'Cancelled'],
};
export const ORDER_STATE_BADGE: Record<PurchaseOrderState, [Tone, string]> = {
  pending: ['neutral', 'Not billed'],
  part: ['warning', 'Part billed'],
  billed: ['success', 'Billed'],
  closed: ['neutral', 'Closed'],
};
export const JOB_BADGE: Record<JobStatus, [Tone, string]> = {
  open: ['neutral', 'Open'],
  completed: ['success', 'Completed'],
  cancelled: ['danger', 'Cancelled'],
};
export const QC_BADGE: Record<InspectionStatus, [Tone, string]> = {
  accepted: ['success', INSPECTION_STATUS_LABELS.accepted],
  deviation: ['warning', INSPECTION_STATUS_LABELS.deviation],
  rejected: ['danger', INSPECTION_STATUS_LABELS.rejected],
};
