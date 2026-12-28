import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/use-auth';
import { NAV_ITEMS, visibleNav } from '../layouts/nav-config';
import { PermissionGuard } from '../components/common/permission-guard';
import { ForbiddenPage } from '../features/errors/error-pages';
import { FullPageSpinner } from '../components/common/full-page-spinner';

/** Requires an authenticated session. Unauthenticated users are sent to login, remembering where they were going. */
export function ProtectedRoute() {
  const { isLoading, isAuthenticated } = useAuth();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner label="Checking your session" />;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

/** Login and password pages are for signed-out visitors only. */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <FullPageSpinner label="Loading" />;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

/** The dashboard, or for people without it (HR, say) the first page on their menu. */
export function HomeRoute({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  if (can('dashboard.view')) return <>{children}</>;
  const [first] = visibleNav(NAV_ITEMS, can).flatMap((i) => i.children ?? [i]);
  return <Navigate to={first?.to ?? '/profile'} replace />;
}

/** Route-level permission gate. Denied users see a 403 page, not a blank screen. */
export function RequirePermission({ permissions, children }: { permissions: string[]; children: ReactNode }) {
  return (
    <PermissionGuard allOf={permissions} fallback={<ForbiddenPage />}>
      {children}
    </PermissionGuard>
  );
}
