import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useForm, type FieldError, type FieldErrors, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, applyFieldIssues } from '../../lib/api';
import { Input, Select, Textarea } from '../ui/input';
import { FormDialog } from './form-dialog';
import { FormField } from './form-field';
import { MasterHelp, noneYet, type MasterKey } from './master-help';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'time' | 'datetime-local' | 'email' | 'select' | 'textarea';
  options?: Array<{ value: string; label: string }>;
  /** Select only: also offers a saved value that is not among the options, such as one typed in earlier. */
  keepSaved?: boolean;
  /** Select only: the master its options come from, named while that is still empty. */
  master?: MasterKey;
  /** Free text with these offered as suggestions. */
  suggestions?: Array<{ value: string; label?: string }>;
  placeholder?: string;
  hint?: string;
  step?: string;
  required?: boolean;
  wide?: boolean;
  /** Shown at the end of the label line. */
  extra?: ReactNode;
  /** Select only: replaces the default of storing the value, for choices that fill other fields too. */
  onChange?: (value: string) => void;
}

export function FieldInput({
  def,
  form,
  name = def.name,
  ...aria
}: {
  def: FieldDef;
  form: UseFormReturn<FieldValues>;
  name?: string;
  id?: string;
  'aria-label'?: string;
}) {
  const listId = useId();
  const props = { ...aria, ...form.register(name) };
  if (def.type === 'select') {
    const saved = String((def.keepSaved && form.formState.defaultValues?.[name]) || '');
    const value = String(form.watch(name) ?? '');
    const none = def.master && !def.options?.length ? noneYet(def.master) : undefined;
    const offered = (value && value === saved) || def.options?.some((o) => o.value === value);
    // Controlled, because the options may arrive after the value has been set.
    return (
      <Select {...props} value={value} onChange={def.onChange ? (e) => def.onChange!(e.target.value) : props.onChange}>
        {def.placeholder ? <option value="">{none ?? def.placeholder}</option> : null}
        {/* Without this the browser would show the first option although something else, or nothing, is stored. */}
        {offered || (!value && def.placeholder) ? null : <option value={value}>{value || 'Select'}</option>}
        {saved && !def.options?.some((o) => o.value === saved) ? <option value={saved}>{saved}</option> : null}
        {def.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    );
  }
  if (def.type === 'textarea') return <Textarea className="min-h-14" {...props} />;
  return (
    <>
      <Input
        type={def.type ?? 'text'}
        step={def.step}
        min={def.type === 'number' ? 0 : undefined}
        placeholder={def.placeholder}
        autoComplete="off"
        required={def.required}
        list={def.suggestions ? listId : undefined}
        {...props}
      />
      {def.suggestions ? (
        <datalist id={listId}>
          {def.suggestions.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </datalist>
      ) : null}
    </>
  );
}

export function errorAt(errors: FieldErrors, name: string): string | undefined {
  const found = name
    .split('.')
    .reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], errors);
  return (found as FieldError | undefined)?.message;
}

export function FieldGrid({ fields, form }: { fields: FieldDef[]; form: UseFormReturn<FieldValues> }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {fields.map((f) => (
        <FormField
          key={f.name}
          label={f.label}
          required={f.required}
          hint={f.master && !f.options?.length ? <MasterHelp master={f.master} /> : f.hint}
          extra={f.extra}
          error={errorAt(form.formState.errors, f.name)}
          className={f.type === 'textarea' ? 'col-span-full' : f.wide ? 'col-span-2' : undefined}
        >
          <FieldInput def={f} form={form} />
        </FormField>
      ))}
    </div>
  );
}

/** Blank strings for null, which inputs cannot hold. The schemas turn blanks back into null. */
export function formValues(values: object): FieldValues {
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [
      k,
      v === null || v === undefined
        ? ''
        : Array.isArray(v)
          ? v.map((x: unknown) => (x && typeof x === 'object' ? formValues(x) : x))
          : typeof v === 'number'
            ? String(v)
            : v,
    ]),
  );
}

/**
 * Modal form checked by the same schema the API uses. `onSave` receives the parsed values; when the
 * server refuses them, its messages appear on the matching fields and the dialog stays open.
 */
export function RecordDialog<Input>({
  schema,
  defaults,
  onSave,
  onClose,
  children,
  ...dialog
}: {
  schema: unknown;
  defaults: object;
  onSave: (input: Input) => Promise<unknown>;
  onClose: () => void;
  children: (form: UseFormReturn<FieldValues>) => ReactNode;
  title: string;
  description?: string;
  submitLabel: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<FieldValues>({
    resolver: zodResolver(schema as never) as never,
    defaultValues: formValues(defaults),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    // A form opened from a field of another form must not submit that one too.
    event.stopPropagation();
    setFormError(null);
    void form.handleSubmit(async (values) => {
      try {
        await onSave(values as Input);
      } catch (err) {
        if (err instanceof ApiError) applyFieldIssues(err.details, form.setError as never);
        setFormError(
          err instanceof ApiError && err.details?.length
            ? err.details.map((d) => d.message).join('. ')
            : err instanceof Error
              ? err.message
              : 'Could not save. Please try again.',
        );
        return;
      }
      // Orders, job cards, reports and dispatches all feed each other, so everything on screen is refreshed.
      void queryClient.invalidateQueries();
      onClose();
    })(event);
  };
  return (
    <FormDialog
      {...dialog}
      open
      onOpenChange={(open) => !open && onClose()}
      isSubmitting={form.formState.isSubmitting}
      onSubmit={submit}
      formError={formError}
    >
      {children(form)}
    </FormDialog>
  );
}
