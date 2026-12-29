import { ExternalLink } from 'lucide-react';
import { useAuth } from '../../hooks/use-auth';
import { Dialog, DialogBody, DialogContent, DialogHeader } from '../ui/dialog';
import { ErrorState } from './state-views';

/** The masters that fill drop-downs: what to say while one is empty, and where its records are added. */
const MASTERS = {
  parts: { none: 'No parts added yet', title: 'Part master', to: '/masters/parts' },
  machines: { none: 'No machines added yet', title: 'Machine master', to: '/masters/machines' },
  employees: { none: 'No employees added yet', title: 'Employee master', to: '/employees' },
  processors: { none: 'No processors added yet', title: 'Processor master', to: '/masters/processors' },
  processes: { none: 'No processes added yet', title: 'Process master', to: '/masters/processes' },
  instruments: { none: 'No instruments added yet', title: 'Instrument master', to: '/masters/instruments' },
} as const;
export type MasterKey = keyof typeof MASTERS;
export const noneYet = (master: MasterKey) => MASTERS[master].none;

/** Opens in a new tab so that what is typed in the form stays; the drop-down fills itself on coming back. */
export function MasterHelp({ master }: { master: MasterKey }) {
  const { can } = useAuth();
  const { none, title, to } = MASTERS[master];
  return (
    <p className="text-xs text-muted-foreground print:hidden">
      {none}.{' '}
      {can('masters.edit') ? (
        <a
          href={to}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          Add in {title} <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      ) : (
        `Ask for one to be added in the ${title}.`
      )}
    </p>
  );
}

/** In place of a form whose drop-downs could not be loaded, which would otherwise just not open. */
export function FormLoadError({ error, onRetry, onClose }: { error: Error; onRetry: () => void; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="sm">
        <DialogHeader title="The form could not be opened" />
        <DialogBody>
          <ErrorState message={error.message} onRetry={onRetry} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
