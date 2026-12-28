import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@abvigor/shared';
import { AuthLayout } from '../../components/layout/auth-layout';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import { FormField } from '../../components/common/form-field';
import { Input } from '../../components/ui/input';
import { PasswordInput } from '../../components/common/password-input';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../hooks/use-auth';

/** Only the email is remembered, and only on this device. Passwords are never stored. */
const REMEMBER_KEY = 'abvigor.remember-email';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'INVALID_CREDENTIALS') return 'Invalid email or password.';
    if (err.code === 'VALIDATION_ERROR') return 'Please check the highlighted fields.';
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const remembered = typeof window !== 'undefined' ? window.localStorage.getItem(REMEMBER_KEY) : null;
  const [remember, setRemember] = useState(Boolean(remembered));
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: remembered ?? '', password: '' },
  });
  const { register, handleSubmit, formState, setFocus } = form;

  useEffect(() => {
    setFocus(remembered ? 'password' : 'email');
  }, [remembered, setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      await signIn(values);
      if (remember) window.localStorage.setItem(REMEMBER_KEY, values.email);
      else window.localStorage.removeItem(REMEMBER_KEY);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith('/') ? from : '/dashboard', { replace: true });
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      submitting.current = false;
    }
  });

  return (
    <AuthLayout title="Welcome back" description="Sign in with your email and password.">
      <form
        onSubmit={onSubmit}
        noValidate
        className="space-y-4"
        aria-describedby={formError ? 'login-error' : undefined}
      >
        {formError ? (
          <div
            id="login-error"
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}
        <FormField label="Email address" required error={formState.errors.email?.message}>
          <Input type="email" autoComplete="username" inputMode="email" {...register('email')} />
        </FormField>
        <FormField
          label="Password"
          required
          error={formState.errors.password?.message}
          extra={
            <Link to="/forgot-password" className="text-xs font-semibold text-primary hover:underline">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput {...register('password')} />
        </FormField>
        <label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm text-foreground">
          <Checkbox checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Remember my email on this device
        </label>
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={formState.isSubmitting}>
          {formState.isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthLayout>
  );
}
