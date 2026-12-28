import { useMemo } from 'react';
import { Checkbox } from '../ui/checkbox';
import { Badge } from '../ui/badge';
import { cn } from '../../lib/utils';
import type { PermissionGroup } from '../../services/permissions.service';

export const MATRIX_ACTIONS = ['view', 'create', 'edit', 'delete', 'assign', 'record'] as const;
type MatrixAction = (typeof MATRIX_ACTIONS)[number];
const ACTION_LABEL: Record<MatrixAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  assign: 'Assign',
  record: 'Record',
};

interface PermissionMatrixProps {
  groups: PermissionGroup[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  readOnly?: boolean;
}

const BOX = 'size-4 accent-primary disabled:cursor-not-allowed';

/**
 * Module × action grid. On desktop it is a table; below md each module row becomes a stacked card
 * with labelled action toggles, so nothing needs horizontal scrolling. Module rows toggle their own
 * permissions and the header toggles everything. Cells with no backing permission show an en dash.
 */
export function PermissionMatrix({ groups, selected, onChange, readOnly }: PermissionMatrixProps) {
  const allIds = useMemo(() => groups.flatMap((g) => g.permissions.map((p) => p.id)), [groups]);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = allIds.some((id) => selected.has(id)) && !allSelected;

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-accent/40 px-4 py-3">
        <label className="flex min-h-8 items-center gap-2.5 text-sm font-semibold text-foreground">
          <Checkbox
            aria-label="Select all permissions"
            className={BOX}
            disabled={readOnly || allIds.length === 0}
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected;
            }}
            onChange={(e) => toggle(allIds, e.target.checked)}
          />
          All permissions
        </label>
        <Badge tone="primary" aria-live="polite">
          {selected.size} of {allIds.length} selected
        </Badge>
      </div>

      <table className="block w-full border-collapse text-sm md:table">
        <caption className="sr-only">Permission matrix. Select the actions each module allows.</caption>
        <thead className="hidden bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              Module
            </th>
            {MATRIX_ACTIONS.map((a) => (
              <th key={a} scope="col" className="px-3 py-3 text-center font-semibold">
                {ACTION_LABEL[a]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block divide-y divide-border md:table-row-group">
          {groups.map((group) => {
            const byAction = new Map(group.permissions.map((p) => [p.action, p]));
            const ids = group.permissions.map((p) => p.id);
            const moduleAll = ids.length > 0 && ids.every((id) => selected.has(id));
            const moduleSome = ids.some((id) => selected.has(id)) && !moduleAll;
            const count = ids.filter((id) => selected.has(id)).length;
            return (
              <tr key={group.module} className="block p-4 transition-colors hover:bg-accent/30 md:table-row md:p-0">
                <th
                  scope="row"
                  className="block pb-3 text-left font-semibold text-foreground md:table-cell md:px-4 md:py-1.5 md:pb-1.5 md:font-medium"
                >
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex min-h-8 items-center gap-2.5">
                      <Checkbox
                        aria-label={`Select all ${group.category} permissions`}
                        className={BOX}
                        disabled={readOnly}
                        checked={moduleAll}
                        ref={(el) => {
                          if (el) el.indeterminate = moduleSome;
                        }}
                        onChange={(e) => toggle(ids, e.target.checked)}
                      />
                      <span>{group.category}</span>
                    </label>
                    <span className="text-xs font-medium tabular-nums text-muted-foreground md:hidden">
                      {count}/{ids.length}
                    </span>
                  </div>
                </th>
                {MATRIX_ACTIONS.map((action) => {
                  const perm = byAction.get(action);
                  return (
                    <td
                      key={action}
                      data-label={ACTION_LABEL[action]}
                      className="flex min-h-11 items-center justify-between py-1 before:text-sm before:font-medium before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:px-3 md:py-1.5 md:text-center md:before:content-none"
                    >
                      {perm ? (
                        <Checkbox
                          aria-label={`${group.category}: ${ACTION_LABEL[action]}`}
                          className={cn(BOX, 'ml-auto md:ml-0')}
                          disabled={readOnly}
                          checked={selected.has(perm.id)}
                          onChange={(e) => toggle([perm.id], e.target.checked)}
                        />
                      ) : (
                        <span
                          className="ml-auto pr-1 text-muted-foreground md:ml-0 md:pr-0"
                          aria-label="Not applicable"
                        >
                          –
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
