import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { REQUIRED_STAGES, STAGES, STAGE_LABELS } from '@abvigor/shared';

/** The stages a part or job passes, always in shop order. Final QC and dispatch are part of every route. */
export function RouteField({ form }: { form: UseFormReturn<FieldValues> }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Route</legend>
      <div className="flex flex-wrap gap-2">
        {STAGES.map((s) => {
          const fixed = REQUIRED_STAGES.includes(s);
          return (
            <label
              key={s}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent has-[:disabled]:cursor-default"
            >
              {fixed ? (
                <input type="checkbox" checked disabled readOnly className="accent-primary" />
              ) : (
                <input type="checkbox" value={s} className="accent-primary" {...form.register('route')} />
              )}
              {STAGE_LABELS[s]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
