import { Outlet } from 'react-router-dom';
import { AppSidebar, MobileSidebar } from './app-sidebar';
import { Breadcrumbs, TopNavbar } from './top-navbar';

/** The authenticated shell: sidebar, navbar, breadcrumbs for small screens, and the routed page. */
export function AppLayout() {
  return (
    <div className="flex min-h-[calc(100vh-var(--bar))] bg-background">
      <AppSidebar />
      <MobileSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNavbar />
        <div className="border-b border-border bg-card px-4 py-2 md:hidden">
          <Breadcrumbs />
        </div>
        <main id="main" className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-4 lg:px-5" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
