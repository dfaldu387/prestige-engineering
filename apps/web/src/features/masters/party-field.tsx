import { useState } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { PARTY_LABELS, partySchema, type Party, type PartyKind } from '@abvigor/shared';
import { FieldGrid, RecordDialog, type FieldDef } from '../../components/common/record-dialog';
import { useAuth } from '../../hooks/use-auth';
import { api } from '../../lib/api';
import { byName, withSaved } from '../../lib/erp';
import { partyFields, withStatusText } from './simple-pages';

/** A buyer or supplier drop-down that can also add and correct the names in it without leaving the form. */
export function partyField(
  form: UseFormReturn<FieldValues>,
  kind: Exclude<PartyKind, 'processor'>,
  parties: Party[],
  saved: { id: string | null | undefined; name: string | null | undefined },
  field: Pick<FieldDef, 'name' | 'label' | 'required' | 'wide'>,
): FieldDef {
  const what = PARTY_LABELS[kind].toLowerCase();
  const options = withSaved(byName(parties), saved.id, saved.name);
  return {
    ...field,
    type: 'select',
    placeholder: options.length ? (field.required ? `Select ${what}` : 'Not set') : `No ${what}s added yet`,
    options,
    extra: <PartyLinks form={form} kind={kind} name={field.name} parties={parties} />,
  };
}

function PartyLinks({
  form,
  kind,
  name,
  parties,
}: {
  form: UseFormReturn<FieldValues>;
  kind: Exclude<PartyKind, 'processor'>;
  name: string;
  parties: Party[];
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState<'new' | 'edit' | null>(null);
  const chosen = parties.find((p) => p.id === form.watch(name));
  if (!can('masters.edit')) return null;
  const what = PARTY_LABELS[kind].toLowerCase();
  const record = open === 'edit' ? chosen : undefined;
  const link = 'text-xs font-medium text-primary hover:underline disabled:hidden';
  return (
    <span className="flex gap-3">
      {chosen ? (
        <button type="button" className={link} aria-label={`Edit ${what}`} onClick={() => setOpen('edit')}>
          Edit
        </button>
      ) : null}
      <button type="button" className={link} aria-label={`New ${what}`} onClick={() => setOpen('new')}>
        + New
      </button>
      {open ? (
        <RecordDialog
          title={record ? `Edit ${record.name}` : `New ${what}`}
          submitLabel={`Save ${what}`}
          size="lg"
          schema={partySchema}
          defaults={withStatusText(record ?? { isActive: true })}
          onClose={() => setOpen(null)}
          onSave={async (input) => {
            const { data } = await (record
              ? api.put<{ id: string }>(`/masters/parties/${record.id}?kind=${kind}`, input)
              : api.post<{ id: string }>(`/masters/parties?kind=${kind}`, input));
            form.setValue(name, data.id, { shouldDirty: true, shouldValidate: true });
            toast.success('Saved');
          }}
        >
          {(inner) => <FieldGrid form={inner} fields={partyFields(kind)} />}
        </RecordDialog>
      ) : null}
    </span>
  );
}
