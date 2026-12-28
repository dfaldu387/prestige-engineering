import type { CurrentAdmin, ForgotPasswordInput, LoginInput, ResetPasswordInput } from '@abvigor/shared';
import { api } from '../lib/api';

export const authService = {
  login: (input: LoginInput) => api.post<{ admin: CurrentAdmin; accessTokenExpiresIn: number }>('/auth/login', input),
  me: () => api.get<CurrentAdmin>('/auth/me'),
  logout: () => api.post<{ loggedOut: true }>('/auth/logout'),
  forgotPassword: (input: ForgotPasswordInput) => api.post<{ message: string }>('/auth/forgot-password', input),
  resetPassword: (input: Pick<ResetPasswordInput, 'token' | 'password' | 'confirmPassword'>) =>
    api.post<{ message: string }>('/auth/reset-password', input),
};
