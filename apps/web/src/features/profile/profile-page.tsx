import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { History, LogOut, Monitor, ShieldCheck, Trash2, Upload, UserCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Skeleton } from '../../components/ui/skeleton';
import { cn } from '../../lib/utils';
import {
  changePasswordSchema,
  profileUpdateSchema,
  type AdminProfile,
  type ChangePasswordInput,
  type ProfileUpdateInput,
  type SessionItem,
  type LoginHistoryItem,
} from '@abvigor/shared';
import { FormField } from '../../components/common/form-field';
import { PasswordInput } from '../../components/common/password-input';
import { PermissionGuard } from '../../components/common/permission-guard';
import { Pagination } from '../../components/common/pagination';
import { DataTable, type Column, type Sort } from '../../components/common/data-table';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/state-views';
import { StatusBadge } from '../../components/common/status-badge';
import { UserAvatar } from '../../components/common/user-avatar';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useAuth } from '../../hooks/use-auth';
import { ME_QUERY_KEY } from '../../contexts/auth-context';
import { ApiError, applyFieldIssues } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { profileService } from '../../services/profile.service';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR = ['image/png', 'image/jpeg', 'image/webp'];

const TABS = [
  { id: 'personal', label: 'Personal information', icon: UserCircle },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'sessions', label: 'Active sessions', icon: Monitor },
  { id: 'history', label: 'Login history', icon: History },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function ProfilePage() {
  const { can, admin } = useAuth();
  const [params, setParams] = useSearchParams();
  const canView = can('profile.view');
  const canEdit = can('profile.edit');

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await profileService.get()).data,
    enabled: canView,
  });

  const requested = params.get('tab');
  const tab: TabId = TABS.some((t) => t.id === requested) ? (requested as TabId) : 'personal';
  const selectTab = (id: TabId) => setParams(id === 'personal' ? {} : { tab: id }, { replace: true });

  if (!canView) return null;
  const data = profile.data;
  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-panel">
        <div className="relative h-16 bg-brand-gradient" aria-hidden="true"></div>
        <div className="flex flex-col gap-4 px-4 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-end gap-4">
            <div className="-mt-8 shrink-0 rounded-2xl bg-card p-1 shadow-lift">
              <UserAvatar
                name={data?.fullName ?? admin?.fullName ?? ''}
                src={data?.avatarUrl ?? admin?.avatarUrl ?? null}
                size="lg"
              />
            </div>
            <div className="min-w-0 pb-1">
              {data ? (
                <>
                  <h1 className="truncate text-2xl font-bold tracking-tight text-foreground">{data.fullName}</h1>
                  <p className="truncate text-sm text-muted-foreground">{data.email}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(admin?.roles ?? []).map((r) => (
                      <Badge key={r.id} tone={r.slug === 'super-admin' ? 'primary' : 'neutral'}>
                        {r.name}
                      </Badge>
                    ))}
                    <StatusBadge status={data.status} />
                  </div>
                </>
              ) : (
                <Skeleton className="h-10 w-56" />
              )}
            </div>
          </div>
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Profile sections"
        className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-card p-1.5"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`profile-tab-${id}`}
              aria-selected={selected}
              aria-controls={`profile-panel-${id}`}
              onClick={() => selectTab(id)}
              className={cn(
                'flex min-h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'bg-brand-gradient text-white shadow-lift'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {profile.isPending ? (
        <LoadingSkeleton rows={8} />
      ) : profile.isError ? (
        <ErrorState message={profile.error.message} onRetry={() => profile.refetch()} />
      ) : data ? (
        <div
          role="tabpanel"
          id={`profile-panel-${tab}`}
          aria-labelledby={`profile-tab-${tab}`}
          className="animate-fade-in"
        >
          {tab === 'personal' ? (
            <div className="grid min-w-0 gap-6 xl:grid-cols-3">
              <div className="min-w-0 xl:col-span-2">
                <PersonalInfoCard profile={data} canEdit={canEdit} />
              </div>
              <AvatarCard profile={data} canEdit={canEdit} />
            </div>
          ) : null}
          {tab === 'security' ? (
            <div className="max-w-2xl">
              <PasswordCard canEdit={canEdit} />
            </div>
          ) : null}
          {tab === 'sessions' ? <SessionsCard canEdit={canEdit} /> : null}
          {tab === 'history' ? (
            <div className="grid min-w-0 gap-6 xl:grid-cols-3">
              <div className="min-w-0 xl:col-span-2">
                <LoginHistoryCard />
              </div>
              <div className="min-w-0">
                <ActivityCard profile={data} />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PersonalInfoCard({ profile, canEdit }: { profile: AdminProfile; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ProfileUpdateInput>({
    resolver: zodResolver(profileUpdateSchema) as never,
    defaultValues: {
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone ?? '',
      jobTitle: profile.jobTitle ?? '',
      department: profile.department ?? '',
    } as ProfileUpdateInput,
  });
  const { register, handleSubmit, reset, setError, formState } = form;

  const save = useMutation({
    mutationFn: (values: ProfileUpdateInput) => profileService.update(values),
    onSuccess: (res) => {
      toast.success('Profile saved');
      setFormError(null);
      reset({
        fullName: res.data.fullName,
        email: res.data.email,
        phone: res.data.phone ?? '',
        jobTitle: res.data.jobTitle ?? '',
        department: res.data.department ?? '',
      } as ProfileUpdateInput);
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') applyFieldIssues(err.details, setError as never);
      setFormError(err instanceof ApiError ? err.message : 'Could not save your profile.');
    },
  });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => void handleSubmit((v) => save.mutate(v))(e);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Personal information</CardTitle>
        <CardDescription>Shown to other admins in the directory.</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit} noValidate>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-800 dark:text-red-300 sm:col-span-2"
            >
              {formError}
            </div>
          ) : null}
          <FormField label="Full name" required error={formState.errors.fullName?.message}>
            <Input disabled={!canEdit} autoComplete="name" {...register('fullName')} />
          </FormField>
          <FormField label="Email" required error={formState.errors.email?.message}>
            <Input type="email" disabled={!canEdit} autoComplete="email" {...register('email')} />
          </FormField>
          <FormField label="Phone" error={formState.errors.phone?.message}>
            <Input type="tel" disabled={!canEdit} autoComplete="tel" {...register('phone')} />
          </FormField>
          <FormField label="Job title" error={formState.errors.jobTitle?.message}>
            <Input disabled={!canEdit} {...register('jobTitle')} />
          </FormField>
          <FormField label="Department" error={formState.errors.department?.message} className="sm:col-span-2">
            <Input disabled={!canEdit} {...register('department')} />
          </FormField>
          <div className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2">
            Account status: <StatusBadge status={profile.status} />
          </div>
        </CardContent>
        <PermissionGuard allOf={['profile.edit']}>
          <CardFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                reset();
                setFormError(null);
              }}
              disabled={!formState.isDirty || save.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={!formState.isDirty}>
              Save changes
            </Button>
          </CardFooter>
        </PermissionGuard>
      </form>
    </Card>
  );
}

function AvatarCard({ profile, canEdit }: { profile: AdminProfile; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [localError, setLocalError] = useState<string | null>(null);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
  };
  const upload = useMutation({
    mutationFn: (file: File) => profileService.uploadAvatar(file),
    onSuccess: () => {
      toast.success('Profile picture updated');
      refresh();
    },
    onError: (err: unknown) => setLocalError(err instanceof ApiError ? err.message : 'Upload failed'),
  });
  const remove = useMutation({
    mutationFn: () => profileService.removeAvatar(),
    onSuccess: () => {
      toast.success('Profile picture removed');
      refresh();
    },
    onError: () => toast.error('Could not remove the picture'),
  });

  const onPick = (file: File | undefined) => {
    setLocalError(null);
    if (!file) return;
    if (!ALLOWED_AVATAR.includes(file.type)) return setLocalError('Use a PNG, JPEG or WebP image.');
    if (file.size > MAX_AVATAR_BYTES) return setLocalError('The image must be 2 MB or smaller.');
    upload.mutate(file);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile picture</CardTitle>
        <CardDescription>PNG, JPEG or WebP, up to 2 MB.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        <UserAvatar name={profile.fullName} src={profile.avatarUrl} size="lg" />
        {localError ? (
          <p role="alert" className="text-sm text-destructive">
            {localError}
          </p>
        ) : null}
        <PermissionGuard allOf={['profile.edit']}>
          <div className="flex flex-wrap justify-center gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 focus-within:ring-2 focus-within:ring-ring">
              <Upload className="size-4" aria-hidden="true" />
              {upload.isPending ? 'Uploading…' : 'Upload new'}
              <input
                type="file"
                accept={ALLOWED_AVATAR.join(',')}
                className="sr-only"
                disabled={!canEdit || upload.isPending}
                onChange={(e) => {
                  onPick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <Button variant="outline" onClick={() => remove.mutate()} disabled={!profile.avatarUrl || remove.isPending}>
              <Trash2 aria-hidden="true" /> Remove
            </Button>
          </div>
        </PermissionGuard>
      </CardContent>
    </Card>
  );
}

function PasswordCard({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema) as never,
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const { register, handleSubmit, reset, setError, formState } = form;

  const change = useMutation({
    mutationFn: (values: ChangePasswordInput) => profileService.changePassword(values),
    onSuccess: () => {
      toast.success('Password updated. Other devices were signed out.');
      reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['profile', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') applyFieldIssues(err.details, setError as never);
      setFormError(err instanceof ApiError ? err.message : 'Could not change your password.');
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>Changing your password signs out every other session.</CardDescription>
      </CardHeader>
      <form onSubmit={(e) => void handleSubmit((v) => change.mutate(v))(e)} noValidate>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-800 dark:text-red-300 sm:col-span-2"
            >
              {formError}
            </div>
          ) : null}
          <FormField
            label="Current password"
            required
            error={formState.errors.currentPassword?.message}
            className="sm:col-span-2"
          >
            <PasswordInput disabled={!canEdit} autoComplete="current-password" {...register('currentPassword')} />
          </FormField>
          <FormField
            label="New password"
            required
            error={formState.errors.newPassword?.message}
            hint="12+ characters with upper, lower, number and symbol."
          >
            <PasswordInput disabled={!canEdit} autoComplete="new-password" {...register('newPassword')} />
          </FormField>
          <FormField label="Confirm new password" required error={formState.errors.confirmPassword?.message}>
            <PasswordInput disabled={!canEdit} autoComplete="new-password" {...register('confirmPassword')} />
          </FormField>
        </CardContent>
        <PermissionGuard allOf={['profile.edit']}>
          <CardFooter>
            <Button type="submit" loading={change.isPending}>
              Update password
            </Button>
          </CardFooter>
        </PermissionGuard>
      </form>
    </Card>
  );
}

function SessionsCard({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: ['profile', 'sessions'],
    queryFn: async () => (await profileService.sessions()).data as SessionItem[],
  });
  const revoke = useMutation({
    mutationFn: (id: string) => profileService.revokeSession(id),
    onSuccess: () => {
      toast.success('Session signed out');
      void queryClient.invalidateQueries({ queryKey: ['profile', 'sessions'] });
    },
    onError: (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Could not sign out that session'),
  });
  const others = useMutation({
    mutationFn: () => profileService.logoutOthers(),
    onSuccess: (res) => {
      toast.success(
        res.data.revoked ? `Signed out ${res.data.revoked} other session(s)` : 'No other sessions to sign out',
      );
      void queryClient.invalidateQueries({ queryKey: ['profile', 'sessions'] });
    },
    onError: () => toast.error('Could not sign out other sessions'),
  });

  const list = sessions.data ?? [];
  const otherCount = list.filter((s) => !s.isCurrent).length;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <div>
          <CardTitle>Active sessions</CardTitle>
          <CardDescription>Devices currently signed in to your account.</CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => others.mutate()}
          disabled={!canEdit || otherCount === 0 || others.isPending}
        >
          <LogOut aria-hidden="true" /> Sign out other sessions
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {sessions.isError ? (
          <ErrorState message={sessions.error.message} onRetry={() => sessions.refetch()} />
        ) : (
          <ul className="divide-y divide-border">
            {sessions.isPending ? (
              <li className="p-5">
                <LoadingSkeleton rows={2} />
              </li>
            ) : null}
            {list.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Monitor className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                      {summarizeAgent(s.userAgent)}
                      {s.isCurrent ? <Badge tone="primary">This device</Badge> : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {s.ipAddress ?? 'Unknown IP'} · last used {formatRelative(s.lastUsedAt ?? s.createdAt)}
                    </p>
                  </div>
                </div>
                {!s.isCurrent ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => revoke.mutate(s.id)}
                    disabled={!canEdit || revoke.isPending}
                  >
                    Sign out
                  </Button>
                ) : null}
              </li>
            ))}
            {sessions.isSuccess && list.length === 0 ? (
              <li>
                <EmptyState title="No active sessions" />
              </li>
            ) : null}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function summarizeAgent(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

function ActivityCard({ profile }: { profile: AdminProfile }) {
  const activity = useQuery({
    queryKey: ['profile', 'activity'],
    queryFn: async () => (await profileService.accountActivity()).data,
  });
  const rows: Array<[string, string]> = [
    ['Account created', formatDateTime(activity.data?.createdAt ?? profile.createdAt)],
    ['Last sign-in', formatDateTime(activity.data?.lastLoginAt ?? profile.lastLoginAt)],
    ['Password last changed', formatDateTime(activity.data?.passwordChangedAt ?? null)],
  ];
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <UserAvatar name={profile.fullName} src={profile.avatarUrl} size="sm" />
          <div className="min-w-0">
            <CardTitle className="truncate">{profile.fullName}</CardTitle>
            <CardDescription className="truncate">{profile.email}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium text-foreground">{activity.isPending ? '…' : value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function LoginHistoryCard() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [sort, setSort] = useState<Sort | null>(null);
  const history = useQuery({
    queryKey: ['profile', 'login-history', page, pageSize, sort],
    queryFn: () => profileService.loginHistory(page, pageSize, sort),
    placeholderData: keepPreviousData,
  });
  const columns: Column<LoginHistoryItem>[] = [
    {
      key: 'when',
      sort: true,
      header: 'When',
      cell: (r) => formatRelative(r.createdAt),
      className: 'whitespace-nowrap text-muted-foreground',
    },
    {
      key: 'result',
      sort: true,
      header: 'Result',
      cell: (r) =>
        r.success ? (
          <Badge tone="success">Success</Badge>
        ) : (
          <Badge tone="danger">{labelFailure(r.failureReason)}</Badge>
        ),
    },
    {
      key: 'ip',
      sort: true,
      header: 'IP',
      hideBelow: 'lg',
      className: 'text-muted-foreground',
      cell: (r) => r.ipAddress ?? '—',
    },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent sign-ins</CardTitle>
        <CardDescription>Successful and failed attempts on your account.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {history.isError ? (
          <ErrorState message={history.error.message} onRetry={() => history.refetch()} />
        ) : (
          <DataTable<LoginHistoryItem>
            caption="Recent sign-ins"
            rows={history.data?.data ?? []}
            isLoading={history.isPending}
            rowKey={(r) => r.id}
            columns={columns}
            sort={sort}
            onSort={(s) => {
              setSort(s);
              setPage(1);
            }}
            emptyState={<EmptyState title="No sign-ins recorded yet" />}
          />
        )}
        {history.data?.meta ? (
          <Pagination
            meta={history.data.meta}
            onPageChange={setPage}
            sizes={[5, 10, 20, 50]}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function labelFailure(reason: string | null): string {
  switch (reason) {
    case 'bad_password':
      return 'Wrong password';
    case 'unknown_account':
      return 'Unknown account';
    case 'inactive':
      return 'Inactive';
    default:
      return 'Failed';
  }
}
