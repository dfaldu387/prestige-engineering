import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/app-layout';
import { FullPageSpinner } from '../components/common/full-page-spinner';
import { NotFoundPage } from '../features/errors/error-pages';
import { HomeRoute, PublicOnlyRoute, ProtectedRoute, RequirePermission } from './route-guards';

const LoginPage = lazy(() => import('../features/auth/login-page').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() =>
  import('../features/auth/forgot-password-page').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('../features/auth/reset-password-page').then((m) => ({ default: m.ResetPasswordPage })),
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/dashboard-page').then((m) => ({ default: m.DashboardPage })),
);
const UsersPage = lazy(() => import('../features/users/users-page').then((m) => ({ default: m.UsersPage })));
const RolesPage = lazy(() => import('../features/roles/roles-page').then((m) => ({ default: m.RolesPage })));
const RoleDetailPage = lazy(() =>
  import('../features/roles/role-detail-page').then((m) => ({ default: m.RoleDetailPage })),
);
const PermissionsPage = lazy(() =>
  import('../features/permissions/permissions-page').then((m) => ({ default: m.PermissionsPage })),
);
const ProfilePage = lazy(() => import('../features/profile/profile-page').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() =>
  import('../features/settings/settings-page').then((m) => ({ default: m.SettingsPage })),
);

/** Papers for printing. They stand alone, without the menu around them. */
const PRINT_PAGES: Array<[path: string, permission: string, page: ComponentType]> = [
  [
    '/print/orders/:id',
    'orders.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintOrderPage }))),
  ],
  [
    '/print/purchases/:id',
    'purchases.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintPurchasePage }))),
  ],
  [
    '/print/attendance',
    'people.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintAttendancePage }))),
  ],
  [
    '/print/production/:id',
    'production.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintProductionPage }))),
  ],
  [
    '/print/cnc-form',
    'production.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintCncFormPage }))),
  ],
  [
    '/print/jobwork',
    'jobwork.view',
    lazy(() => import('../features/print/print-pages').then((m) => ({ default: m.PrintRegisterPage }))),
  ],
];

/** ERP pages: path, permission, component. */
const MODULE_PAGES: Array<[path: string, permission: string, page: ComponentType]> = [
  [
    '/orders',
    'orders.view',
    lazy(() => import('../features/orders/orders-page').then((m) => ({ default: m.OrdersPage }))),
  ],
  [
    '/orders/:id',
    'orders.view',
    lazy(() => import('../features/orders/order-page').then((m) => ({ default: m.OrderPage }))),
  ],
  [
    '/supplier-orders',
    'purchases.view',
    lazy(() => import('../features/purchases/purchases-page').then((m) => ({ default: m.SupplierOrdersPage }))),
  ],
  [
    '/purchase-bills',
    'purchases.view',
    lazy(() => import('../features/purchases/purchases-page').then((m) => ({ default: m.PurchaseBillsPage }))),
  ],
  [
    '/supplier-orders/:id',
    'purchases.view',
    lazy(() => import('../features/purchases/purchase-page').then((m) => ({ default: m.PurchasePage }))),
  ],
  [
    '/purchase-bills/:id',
    'purchases.view',
    lazy(() => import('../features/purchases/purchase-page').then((m) => ({ default: m.PurchasePage }))),
  ],
  ['/jobs', 'jobs.view', lazy(() => import('../features/jobs/jobs-page').then((m) => ({ default: m.JobsPage })))],
  ['/jobs/:id', 'jobs.view', lazy(() => import('../features/jobs/job-page').then((m) => ({ default: m.JobPage })))],
  [
    '/quality/:kind',
    'quality.view',
    lazy(() => import('../features/quality/inspections-page').then((m) => ({ default: m.InspectionsPage }))),
  ],
  [
    '/quality/:kind/new',
    'quality.edit',
    lazy(() => import('../features/quality/inspection-page').then((m) => ({ default: m.InspectionPage }))),
  ],
  [
    '/quality/:kind/:id',
    'quality.view',
    lazy(() => import('../features/quality/inspection-page').then((m) => ({ default: m.InspectionPage }))),
  ],
  [
    '/jobwork',
    'jobwork.view',
    lazy(() => import('../features/jobwork/jobwork-page').then((m) => ({ default: m.JobworkPage }))),
  ],
  [
    '/dispatch',
    'dispatch.view',
    lazy(() => import('../features/dispatch/dispatch-page').then((m) => ({ default: m.DispatchPage }))),
  ],
  [
    '/attendance',
    'people.view',
    lazy(() => import('../features/people/attendance-page').then((m) => ({ default: m.AttendancePage }))),
  ],
  [
    '/production',
    'production.view',
    lazy(() => import('../features/production/production-page').then((m) => ({ default: m.ProductionPage }))),
  ],
  [
    '/production/new',
    'production.edit',
    lazy(() => import('../features/production/production-report').then((m) => ({ default: m.NewProductionPage }))),
  ],
  [
    '/production/:id',
    'production.view',
    lazy(() => import('../features/production/production-report').then((m) => ({ default: m.ProductionReportPage }))),
  ],
  [
    '/employees',
    'people.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.EmployeesPage }))),
  ],
  [
    '/masters/parts',
    'masters.view',
    lazy(() => import('../features/masters/parts-page').then((m) => ({ default: m.PartsPage }))),
  ],
  [
    '/masters/buyers',
    'masters.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.BuyersPage }))),
  ],
  [
    '/masters/suppliers',
    'masters.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.SuppliersPage }))),
  ],
  [
    '/masters/processors',
    'masters.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.ProcessorsPage }))),
  ],
  [
    '/masters/machines',
    'masters.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.MachinesPage }))),
  ],
  [
    '/masters/processes',
    'masters.view',
    lazy(() => import('../features/masters/simple-pages').then((m) => ({ default: m.ProcessesPage }))),
  ],
  [
    '/masters/instruments',
    'masters.view',
    lazy(() => import('../features/masters/instruments-page').then((m) => ({ default: m.InstrumentsPage }))),
  ],
];

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<FullPageSpinner label="Loading page" />}>{children}</Suspense>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <Lazy>
              <LoginPage />
            </Lazy>
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <Lazy>
              <ForgotPasswordPage />
            </Lazy>
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/reset-password"
        element={
          <Lazy>
            <ResetPasswordPage />
          </Lazy>
        }
      />

      <Route element={<ProtectedRoute />}>
        {PRINT_PAGES.map(([path, permission, Page]) => (
          <Route
            key={path}
            path={path}
            element={
              <RequirePermission permissions={[permission]}>
                <Lazy>
                  <Page />
                </Lazy>
              </RequirePermission>
            }
          />
        ))}
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route
            path="/dashboard"
            element={
              <HomeRoute>
                <Lazy>
                  <DashboardPage />
                </Lazy>
              </HomeRoute>
            }
          />
          {MODULE_PAGES.map(([path, permission, Page]) => (
            <Route
              key={path}
              path={path}
              element={
                <RequirePermission permissions={[permission]}>
                  <Lazy>
                    <Page />
                  </Lazy>
                </RequirePermission>
              }
            />
          ))}
          <Route
            path="/users"
            element={
              <RequirePermission permissions={['users.view']}>
                <Lazy>
                  <UsersPage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route
            path="/roles"
            element={
              <RequirePermission permissions={['roles.view']}>
                <Lazy>
                  <RolesPage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route
            path="/roles/:roleId"
            element={
              <RequirePermission permissions={['roles.view']}>
                <Lazy>
                  <RoleDetailPage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route
            path="/permissions"
            element={
              <RequirePermission permissions={['permissions.view']}>
                <Lazy>
                  <PermissionsPage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route
            path="/profile"
            element={
              <RequirePermission permissions={['profile.view']}>
                <Lazy>
                  <ProfilePage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route
            path="/settings"
            element={
              <RequirePermission permissions={['settings.view']}>
                <Lazy>
                  <SettingsPage />
                </Lazy>
              </RequirePermission>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
