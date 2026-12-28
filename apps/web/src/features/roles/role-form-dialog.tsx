import { useEffect, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { roleCreateSchema, roleUpdateSchema, type RoleCreateInput, type RoleUpdateInput } from '@abvigor/shared';
import { FormDialog } from '../../components/common/form-dialog';
import { FormField } from '../../components/common/form-field';
import { Input, Textarea } from '../../components/ui/input';
import { Switch } from '../../components/ui/switch';
import { ApiError, applyFieldIssues } from '../../lib/api';
import { rolesService, type RoleListItem } from '../../services/roles.service';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: RoleListItem | null;
}

interface FormValues {
  name: string;
  description: string;
  isActive: boolean;
}

/** Create or edit a role's details. Permissions are managed on the role's own page. */
export function RoleFormDialog({ open, onOpenChange, role }: Props) {
  const isEdit = Boolean(role);
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(isEdit ? roleUpdateSchema : roleCreateSchema) as never,
    defaultValues: { name: '', description: '', isActive: true },
  });
  const { register, handleSubmit, reset, setError, formState } = form;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset(
      role
        ? { name: role.name, description: role.description ?? '', isActive: role.isActive }
        : { name: '', description: '', isActive: true },
    );
  }, [open, role, reset]);

  const save = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = {
        name: values.name,
        description: values.description.trim() === '' ? null : values.description,
        isActive: values.isActive,
      };
      if (role) {
        const update: RoleUpdateInput = {
          name: payload.name,
          description: payload.description,
        };
        // The Super Admin role cannot be renamed or deactivated; only send changed fields.
        if (values.isActive !== role.isActive) update.isActive = values.isActive;
        return rolesService.update(role.id, update);
      }
      const create: RoleCreateInput = { ...payload, permissionIds: [] };
      return rolesService.create(create);
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Role updated' : 'Role created');
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
      void queryClient.invalidateQueries({ queryKey: ['role'] });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        applyFieldIssues(err.details, setError as never);
      }
      setFormError(err instanceof ApiError ? err.message : 'Could not save the role. Please try again.');
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    setFormError(null);
    void handleSubmit((values) => save.mutate(values))(event);
  };

  const locked = role?.isLocked ?? false;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `Edit ${role?.name}` : 'Create role'}
      description={
        isEdit
          ? 'Change the name, description or availability of this role.'
          : 'Give the role a clear name. You can assign its permissions next.'
      }
      submitLabel={isEdit ? 'Save role' : 'Create role'}
      isSubmitting={save.isPending}
      onSubmit={onSubmit}
      formError={formError}
    >
      <div className="space-y-5">
        <FormField
          label="Role name"
          required
          error={formState.errors.name?.message}
          hint={locked ? 'The Super Admin role is locked and cannot be renamed.' : undefined}
        >
          <Input autoComplete="off" disabled={locked} {...register('name')} />
        </FormField>
        <FormField label="Description" error={formState.errors.description?.message}>
          <Textarea rows={3} {...register('description')} />
        </FormField>
        <div className="flex items-center justify-between rounded-md border border-border p-3">
          <div>
            <p className="text-sm font-medium text-foreground" id="role-active-label">
              Active
            </p>
            <p className="text-xs text-muted-foreground">Inactive roles keep their permissions but grant no access.</p>
          </div>
          <Switch aria-labelledby="role-active-label" disabled={locked} {...register('isActive')} />
        </div>
      </div>
    </FormDialog>
  );
}
