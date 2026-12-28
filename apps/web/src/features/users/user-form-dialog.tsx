import { useEffect, useState, type FormEvent } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { userCreateSchema, userUpdateSchema, type AdminListItem, type UserCreateInput } from '@abvigor/shared';
import { FormDialog } from '../../components/common/form-dialog';
import { FormField } from '../../components/common/form-field';
import { PasswordInput } from '../../components/common/password-input';
import { Input, Select } from '../../components/ui/input';
import { Checkbox } from '../../components/ui/checkbox';
import { ApiError, applyFieldIssues } from '../../lib/api';
import { rolesService, type RoleListItem } from '../../services/roles.service';
import { USERS_QUERY_KEY, usersService } from '../../services/users.service';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminListItem | null;
  /** The signed-in admin id, so the form can protect against self-deactivation in the UI as well as the API. */
  currentAdminId: string;
  canAssignRoles: boolean;
}

type FormValues = UserCreateInput;

const EMPTY: FormValues = {
  fullName: '',
  email: '',
  password: '',
  phone: undefined,
  jobTitle: undefined,
  department: undefined,
  status: 'active',
  roleIds: [],
};

export function UserFormDialog({ open, onOpenChange, user, currentAdminId, canAssignRoles }: Props) {
  const isEdit = Boolean(user);
  const isSelf = user?.id === currentAdminId;
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const roles = useQuery({
    queryKey: ['roles', 'options'],
    queryFn: async () => (await rolesService.list({ page: 1, pageSize: 100, isActive: 'true' })).data as RoleListItem[],
    enabled: open,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(isEdit ? userUpdateSchema : userCreateSchema) as never,
    defaultValues: EMPTY,
  });
  const { register, handleSubmit, reset, control, setError, formState } = form;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (user) {
      reset({
        fullName: user.fullName,
        email: user.email,
        password: '',
        phone: user.phone ?? undefined,
        jobTitle: user.jobTitle ?? undefined,
        department: user.department ?? undefined,
        status: user.status,
        roleIds: user.roles.map((r) => r.id),
      });
    } else {
      reset(EMPTY);
    }
  }, [open, user, reset]);

  const save = useMutation({
    mutationFn: (values: FormValues) => {
      if (user) {
        return usersService.update(user.id, values);
      }
      return usersService.create(values);
    },
    onSuccess: () => {
      toast.success(isEdit ? 'User updated' : 'User created');
      void queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        applyFieldIssues(err.details, setError as never);
        setFormError(err.message);
        return;
      }
      setFormError(err instanceof ApiError ? err.message : 'Could not save the user. Please try again.');
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    setFormError(null);
    void handleSubmit((values) => save.mutate(values))(event);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `Edit ${user?.fullName}` : 'Add admin user'}
      description={
        isEdit
          ? 'Update profile details, status and role assignments.'
          : 'The user can sign in with this email and the password you set.'
      }
      submitLabel={isEdit ? 'Save changes' : 'Create user'}
      isSubmitting={save.isPending}
      onSubmit={onSubmit}
      formError={formError}
      size="lg"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="Full name" required error={formState.errors.fullName?.message} className="sm:col-span-1">
          <Input autoComplete="off" {...register('fullName')} />
        </FormField>
        <FormField label="Email" required error={formState.errors.email?.message}>
          <Input type="email" autoComplete="off" {...register('email')} />
        </FormField>
        {!isSelf ? (
          <FormField
            label={isEdit ? 'New password' : 'Temporary password'}
            required={!isEdit}
            error={formState.errors.password?.message}
            hint={
              isEdit
                ? 'Leave blank to keep the current one. A new one signs this user out everywhere.'
                : '12+ characters with upper, lower, number and symbol. Share it securely.'
            }
          >
            <PasswordInput autoComplete="new-password" {...register('password')} />
          </FormField>
        ) : null}
        <FormField label="Phone" error={formState.errors.phone?.message}>
          <Input type="tel" {...register('phone')} />
        </FormField>
        <FormField label="Job title" error={formState.errors.jobTitle?.message}>
          <Input {...register('jobTitle')} />
        </FormField>
        <FormField label="Department" error={formState.errors.department?.message}>
          <Input {...register('department')} />
        </FormField>
        <FormField label="Status" error={formState.errors.status?.message}>
          <Select {...register('status')} disabled={isSelf}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </FormField>
        <div className="sm:col-span-2">
          <fieldset className="space-y-2" disabled={!canAssignRoles}>
            <legend className="text-sm font-medium text-foreground">Roles</legend>
            {!canAssignRoles ? (
              <p className="text-xs text-muted-foreground">
                You can view role assignments but do not have permission to change them.
              </p>
            ) : null}
            {roles.isPending ? <p className="text-sm text-muted-foreground">Loading roles…</p> : null}
            {roles.isError ? <p className="text-sm text-destructive">Roles could not be loaded.</p> : null}
            <Controller
              control={control}
              name="roleIds"
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {roles.data?.map((role) => {
                    const checked = (field.value ?? []).includes(role.id);
                    return (
                      <label
                        key={role.id}
                        className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3 hover:bg-muted/40 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...(field.value ?? []), role.id]
                              : (field.value ?? []).filter((id) => id !== role.id);
                            field.onChange(next);
                          }}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">{role.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {role.permissionCount} permission{role.permissionCount === 1 ? '' : 's'}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            />
            {formState.errors.roleIds?.message ? (
              <p className="text-xs text-destructive">{formState.errors.roleIds.message}</p>
            ) : null}
          </fieldset>
        </div>
      </div>
    </FormDialog>
  );
}
