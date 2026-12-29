import { Fragment, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';
import { useSidebar } from '../../contexts/sidebar-context';
import { useAuth } from '../../hooks/use-auth';
import { buildCrumbs } from '../../layouts/breadcrumbs';
import { Button } from '../ui/button';
import { ThemeToggle } from '../common/theme-toggle';
import { NotificationsDropdown } from './notifications-dropdown';
import { ProfileDropdown } from './profile-dropdown';

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const crumbs = buildCrumbs(pathname);
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <Fragment key={`${c.label}-${i}`}>
              {i > 0 ? (
                <li aria-hidden="true" className="text-border">
                  /
                </li>
              ) : null}
              <li className="min-w-0 truncate" aria-current={last ? 'page' : undefined}>
                {c.to && !last ? (
                  <Link to={c.to} className="hover:text-primary hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span className={last ? 'font-semibold text-foreground' : undefined}>{c.label}</span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

/** "Where is my order?" from any page: opens the order list with the search applied. */
function GlobalSearch() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = term.trim();
    navigate(q ? `/orders?search=${encodeURIComponent(q)}` : '/orders');
    setTerm('');
  };
  return (
    <form role="search" onSubmit={submit} className="relative hidden w-full max-w-xs sm:block lg:max-w-sm">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Find a PO, buyer, part or invoice"
        aria-label="Search job cards"
        className="h-8 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
      />
    </form>
  );
}

export function TopNavbar() {
  const { setMobileOpen } = useSidebar();
  const { can } = useAuth();
  return (
    <header className="sticky top-[var(--bar)] z-30 flex h-14 items-center gap-3 border-b border-border bg-card px-4 lg:px-5">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
      >
        <Menu aria-hidden="true" />
      </Button>
      <div className="hidden min-w-0 md:block md:w-auto md:max-w-[40%]">
        <Breadcrumbs />
      </div>
      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5">
        {can('orders.view') ? <GlobalSearch /> : null}
        <ThemeToggle />
        <NotificationsDropdown />
        <ProfileDropdown />
      </div>
    </header>
  );
}
