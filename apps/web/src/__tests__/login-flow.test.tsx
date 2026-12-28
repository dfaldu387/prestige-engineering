import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/auth-context';
import { LoginPage } from '../features/auth/login-page';
import { ProtectedRoute } from '../routes/route-guards';

const ADMIN = {
  id: 'a1',
  email: 'admin@abvigor.local',
  fullName: 'Ada Admin',
  phone: null,
  jobTitle: null,
  department: null,
  avatarUrl: null,
  status: 'active',
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  roles: [],
  permissions: ['dashboard.view'],
  isSuperAdmin: false,
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderApp(initialPath = '/dashboard') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<ProtectedRoute />}>
              <Route index element={<p>Dashboard home</p>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('login and route protection', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends anonymous visitors from a protected page to the login form', async () => {
    // /auth/me -> 401, and the refresh attempt also fails
    fetchMock.mockResolvedValue(
      json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'no session' } }),
    );
    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('validates the form before any request is made', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'no session' } }),
    );
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Welcome back' });
    const callsBefore = fetchMock.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
  });

  it('shows a generic message for a wrong password and never reveals which field failed', async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/me'))
        return json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'no' } });
      if (url.endsWith('/auth/login'))
        return json(401, {
          success: false,
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
        });
      return json(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'unexpected' } });
    });
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Welcome back' });
    await user.type(screen.getByLabelText(/Email/), 'admin@abvigor.local');
    await user.type(screen.getByLabelText(/Password/), 'Wrong-Password-1!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });

  it('a successful sign-in lands on the protected page', async () => {
    const user = userEvent.setup();
    let signedIn = false;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/me'))
        return signedIn
          ? json(200, { success: true, data: ADMIN })
          : json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'no' } });
      if (url.endsWith('/auth/login')) {
        signedIn = true;
        return json(200, { success: true, data: { admin: ADMIN, accessTokenExpiresIn: 900 } });
      }
      return json(404, { success: false, error: { code: 'NOT_FOUND', message: 'nope' } });
    });
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Welcome back' });
    await user.type(screen.getByLabelText(/Email/), 'admin@abvigor.local');
    await user.type(screen.getByLabelText(/Password/), 'Correct-Horse-Battery-1!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('Dashboard home')).toBeInTheDocument());
  });
});
