import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/** Fields that are seldom needed stay folded, so forms open with the essentials only. */
export function MoreDetails({
  label = 'More details',
  open = true,
  children,
}: {
  label?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group mt-4 rounded-md border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
        {label}
      </summary>
      <div className="border-t border-border p-3">{children}</div>
    </details>
  );
}

/** Label and value pairs at the top of a record page. */
export function Facts({ items }: { items: Array<[label: string, value: ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 break-words font-medium text-foreground">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
