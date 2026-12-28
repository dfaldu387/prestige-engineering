import type { LucideIcon } from 'lucide-react';
import { Skeleton } from '../ui/skeleton';
import { formatNumber } from '../../lib/format';
import { TONE_CLASSES, type Tone } from '../../lib/tones';
import { cn } from '../../lib/utils';

interface StatCardProps {
  label: string;
  value: number | undefined;
  icon: LucideIcon;
  tone: Tone;
  hint?: string;
  /** Only pass a trend when it is computed from real data. */
  trend?: { label: string; direction: 'up' | 'down' | 'flat' };
  loading?: boolean;
}

export function StatCard({ label, value, icon: Icon, tone, hint, trend, loading }: StatCardProps) {
  const t = TONE_CLASSES[tone];
  return (
    <div className="group relative h-full overflow-hidden rounded-lg border border-border bg-card px-4 py-3 shadow-panel">
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {loading || value === undefined ? (
            <Skeleton className="mt-1 h-7 w-16" />
          ) : (
            <p
              className="mt-0.5 text-3xl font-semibold tabular-nums tracking-tight text-foreground"
              data-testid="stat-value"
            >
              {formatNumber(value)}
            </p>
          )}
          {trend ? (
            <p
              className={cn(
                'mt-1 text-xs font-medium',
                trend.direction === 'up' && 'text-success',
                trend.direction === 'down' && 'text-destructive',
                trend.direction === 'flat' && 'text-muted-foreground',
              )}
            >
              {trend.label}
            </p>
          ) : null}
          {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <div
          className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', t.soft, t.text)}
          aria-hidden="true"
        >
          <Icon className="size-4" />
        </div>
      </div>
    </div>
  );
}
