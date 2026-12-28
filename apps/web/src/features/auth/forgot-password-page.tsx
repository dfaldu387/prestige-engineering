import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@abvigor/shared';
import { AuthLayout } from '../../components/layout/auth-layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { FormField } from '../../components/common/form-field';
import { ApiError } from '../../lib/api';
import { authService } from '../../services/auth.service';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const { register, handleSubmit, formState } = form;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await authService.forgotPassword(values);
      // Same message whether or not the account exists, so this form cannot be used to probe emails.
      setSent(true);
    } catch (err) {
      setFormError(
        err instanceof ApiError && err.code === 'RATE_LIMITED'
          ? err.message
          : 'We could not process the request. Please try again.',
      );
    }
  });

  if (sent) {
    return (
      <AuthLayout
        title="Check your email"
        description="If an admin account exists for that address, a reset link is on its way."
      >
        <p className="text-sm text-muted-foreground">
          The link expires in 30 minutes and can be used once. If nothing arrives, ask your administrator to set a new
          password for you.
        </p>
        <Link to="/login" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset your password" description="Enter the email you use for the admin panel.">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {formError ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-800 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}
        <FormField label="Email" required error={formState.errors.email?.message}>
          <Input type="email" autoComplete="username" {...register('email')} />
        </FormField>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Send reset link
        </Button>
        <p className="text-center text-sm">
          <Link to="/login" className="font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
