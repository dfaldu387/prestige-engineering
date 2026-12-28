import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@abvigor/shared';
import { AuthLayout } from '../../components/layout/auth-layout';
import { Button } from '../../components/ui/button';
import { FormField } from '../../components/common/form-field';
import { PasswordInput } from '../../components/common/password-input';
import { ApiError, applyFieldIssues } from '../../lib/api';
import { authService } from '../../services/auth.service';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  });
  const { register, handleSubmit, formState, setError } = form;

  if (!token) {
    return (
      <AuthLayout title="Reset link required" description="This page needs a reset link from your email.">
        <Link to="/forgot-password" className="text-sm font-medium text-primary hover:underline">
          Request a new link
        </Link>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout title="Password updated" description="For your security, all existing sessions were signed out.">
        <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>
          Continue to sign in
        </Button>
      </AuthLayout>
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await authService.resetPassword({
        token: values.token,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        applyFieldIssues(err.details, setError as never);
        setFormError(err.message);
      } else {
        setFormError('We could not reset your password. Please try again.');
      }
    }
  });

  return (
    <AuthLayout
      title="Choose a new password"
      description="At least 12 characters, with upper and lower case, a number and a symbol."
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {formError ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-800 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}
        <input type="hidden" {...register('token')} />
        <FormField label="New password" required error={formState.errors.password?.message}>
          <PasswordInput autoComplete="new-password" {...register('password')} />
        </FormField>
        <FormField label="Confirm new password" required error={formState.errors.confirmPassword?.message}>
          <PasswordInput autoComplete="new-password" {...register('confirmPassword')} />
        </FormField>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  );
}
