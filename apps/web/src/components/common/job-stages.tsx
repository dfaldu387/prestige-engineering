import { Check, X } from 'lucide-react';
import { STAGE_LABELS, type JobStage, type StageState } from '@abvigor/shared';
import { cn } from '../../lib/utils';

const LOOK: Record<StageState, string> = {
  pending: 'border-border bg-card text-muted-foreground',
  active: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  done: 'border-emerald-600 bg-emerald-600 text-white',
  rejected: 'border-red-600 bg-red-600 text-white',
};
const WORD: Record<StageState, string> = {
  pending: 'waiting',
  active: 'in progress',
  done: 'done',
  rejected: 'rejected',
};

/** Small dots for tables. The words are there for screen readers and on hover. */
export function StageDots({ stages }: { stages: JobStage[] }) {
  return (
    <ol className="flex items-center gap-1">
      {stages.map((s) => {
        const text = `${STAGE_LABELS[s.stage]}: ${s.note ?? WORD[s.state]}`;
        return (
          <li
            key={s.stage}
            title={text}
            className={cn('flex size-4 items-center justify-center rounded-full border', LOOK[s.state])}
          >
            {s.state === 'done' ? <Check className="size-3" aria-hidden="true" /> : null}
            {s.state === 'rejected' ? <X className="size-3" aria-hidden="true" /> : null}
            <span className="sr-only">{text}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The route of one job card, left to right, with the stage that is up next marked. */
export function StageTrack({ stages, current }: { stages: JobStage[]; current: string | null }) {
  return (
    <ol className="isolate flex gap-1 overflow-x-auto p-4">
      {stages.map((s, i) => (
        <li key={s.stage} className="relative flex min-w-28 flex-1 flex-col items-center text-center">
          {i > 0 ? <span className="absolute right-1/2 top-3.5 h-px w-full bg-border" aria-hidden="true" /> : null}
          <span
            className={cn(
              'relative z-10 flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
              LOOK[s.state],
              s.stage === current && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
            )}
          >
            {s.state === 'done' ? (
              <Check className="size-4" aria-hidden="true" />
            ) : s.state === 'rejected' ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              i + 1
            )}
          </span>
          <span className="mt-1.5 text-sm font-medium">{STAGE_LABELS[s.stage]}</span>
          <span className="text-xs text-muted-foreground">{s.note ?? WORD[s.state]}</span>
        </li>
      ))}
    </ol>
  );
}
