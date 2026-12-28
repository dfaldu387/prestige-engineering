import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '../../components/common/confirm-dialog';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';

/** Asks first, deletes, then refreshes everything on screen. The server refuses records that are in use. */
export function DeleteButton({
  path,
  name,
  what,
  note = 'This cannot be undone.',
  onDeleted,
  iconOnly = true,
}: {
  path: string;
  name: string;
  what: string;
  note?: string;
  onDeleted?: () => void;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.delete(path),
    onSuccess: () => {
      setOpen(false);
      toast.success(`${name} deleted`);
      onDeleted?.();
      void client.invalidateQueries();
    },
    onError: (err) => {
      setOpen(false);
      toast.error(err.message);
    },
  });
  return (
    <>
      <Button
        variant={iconOnly ? 'ghost' : 'outline'}
        size={iconOnly ? 'icon' : 'sm'}
        aria-label={`Delete ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Trash2 aria-hidden="true" /> {iconOnly ? null : 'Delete'}
      </Button>
      {open ? (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            open
            onOpenChange={setOpen}
            title={`Delete this ${what}?`}
            description={
              <>
                <span className="font-medium text-foreground">{name}</span> will be deleted. {note}
              </>
            }
            confirmLabel="Delete"
            tone="destructive"
            loading={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        </div>
      ) : null}
    </>
  );
}

export function EditButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Edit ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Pencil aria-hidden="true" />
    </Button>
  );
}
