import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import { useAuth } from '../../hooks/use-auth';
import { useSidebar } from '../../contexts/sidebar-context';
import { NAV_ITEMS, visibleNav, type NavItem } from '../../layouts/nav-config';
import { cn } from '../../lib/utils';
import { Tooltip } from '../ui/tooltip';
import { Button } from '../ui/button';
import { UserAvatar } from '../common/user-avatar';
import { BrandLogo } from './auth-layout';

const ROW =
  'group flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ROW_IDLE = 'text-muted-foreground hover:bg-muted hover:text-foreground';
const ROW_ACTIVE = 'bg-accent text-accent-foreground shadow-[inset_3px_0_0_hsl(var(--primary))]';

/** Renders one navigation level. Nested groups expand inline; collapsed groups open via their first child. */
function NavList({
  items,
  collapsed,
  depth = 0,
  onNavigate,
}: {
  items: NavItem[];
  collapsed: boolean;
  depth?: number;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  return (
    <ul className={cn('space-y-0.5', depth > 0 && 'ml-[1.1rem] mt-0.5 border-l border-border pl-2')}>
      {items.map((item) => {
        if (item.children) {
          const containsActive = item.children.some((c) => c.to && location.pathname.startsWith(c.to));
          return (
            <NavGroup
              key={item.id}
              item={item}
              collapsed={collapsed}
              depth={depth}
              defaultOpen={containsActive || Boolean(item.startOpen)}
              onNavigate={onNavigate}
            />
          );
        }
        const link = (
          <NavLink
            to={item.to!}
            onClick={onNavigate}
            aria-label={collapsed ? item.title : undefined}
            className={({ isActive }) => cn(ROW, collapsed && 'justify-center px-2', isActive ? ROW_ACTIVE : ROW_IDLE)}
          >
            <item.icon className="size-4 shrink-0" aria-hidden="true" />
            {collapsed ? null : <span className="truncate">{item.title}</span>}
          </NavLink>
        );
        return (
          <li key={item.id} className={collapsed ? 'flex justify-center' : undefined}>
            {collapsed ? <Tooltip label={item.title}>{link}</Tooltip> : link}
          </li>
        );
      })}
    </ul>
  );
}

function NavGroup({
  item,
  collapsed,
  depth,
  defaultOpen,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  depth: number;
  defaultOpen: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // Opens when the user arrives on one of its pages from elsewhere, such as a link or the first page after sign-in.
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  if (collapsed) {
    const first = item.children![0]!;
    return (
      <li>
        <Tooltip label={item.title}>
          <NavLink
            to={first.to!}
            onClick={onNavigate}
            aria-label={item.title}
            className={cn(ROW, 'justify-center px-2', ROW_IDLE)}
          >
            <item.icon className="size-4 shrink-0" aria-hidden="true" />
          </NavLink>
        </Tooltip>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(ROW, ROW_IDLE, 'text-left')}
      >
        <item.icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{item.title}</span>
        <ChevronDown
          className={cn('size-4 opacity-70 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open ? <NavList items={item.children!} collapsed={false} depth={depth + 1} onNavigate={onNavigate} /> : null}
    </li>
  );
}

/** Profile summary pinned to the bottom of the sidebar. Links to the profile page. */
function SidebarProfile({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { admin } = useAuth();
  if (!admin) return null;
  const role = admin.roles.find((r) => r.isActive)?.name ?? 'No active role';
  const body = (
    <Link
      to="/profile"
      onClick={onNavigate}
      aria-label={collapsed ? `${admin.fullName}, ${role}. Open profile` : undefined}
      className={cn(
        'flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        collapsed && 'justify-center',
      )}
    >
      <UserAvatar name={admin.fullName} src={admin.avatarUrl} size="sm" />
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-semibold text-foreground">{admin.fullName}</span>
            <span className="block truncate text-xs text-muted-foreground">{role}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </>
      )}
    </Link>
  );
  return collapsed ? <Tooltip label={`${admin.fullName} · ${role}`}>{body}</Tooltip> : body;
}

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { can } = useAuth();
  const items = visibleNav(NAV_ITEMS, can);
  return (
    <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2 py-3">
      <NavList items={items} collapsed={collapsed} onNavigate={onNavigate} />
    </nav>
  );
}

/** Desktop sidebar: white like the company website, collapsible with a persisted preference, tooltips when collapsed. */
export function AppSidebar() {
  const { collapsed, toggleCollapsed } = useSidebar();
  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        'sticky top-[var(--bar)] z-40 hidden h-[calc(100vh-var(--bar))] shrink-0 flex-col border-r border-border bg-card transition-[width] duration-200 ease-out md:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
      aria-label="Sidebar"
    >
      <div
        className={cn(
          'flex h-14 items-center border-b border-border bg-white px-4',
          collapsed && 'justify-center px-2',
        )}
      >
        <BrandLogo compact={collapsed} />
      </div>
      <SidebarBody collapsed={collapsed} />
      {collapsed ? null : (
        <div className="border-t border-border p-2">
          <SidebarProfile collapsed={collapsed} />
        </div>
      )}
      <button
        type="button"
        onClick={toggleCollapsed}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className={cn(
          'group absolute -right-3 z-40 flex size-6 items-center justify-center rounded-full border border-border bg-card text-primary shadow-panel transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'top-7 -translate-y-1/2',
        )}
      >
        {collapsed ? (
          <ChevronsRight className="size-3.5 group-hover:animate-nudge-right" aria-hidden="true" />
        ) : (
          <ChevronsLeft className="size-3.5 group-hover:animate-nudge-left" aria-hidden="true" />
        )}
      </button>
    </aside>
  );
}

/** Mobile drawer: a full-height overlay that closes on navigation, backdrop tap or Escape. */
export function MobileSidebar() {
  const { mobileOpen, setMobileOpen } = useSidebar();
  if (!mobileOpen) return null;
  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <button
        type="button"
        aria-label="Close navigation"
        className="absolute inset-0 bg-slate-900/50"
        onClick={() => setMobileOpen(false)}
      />
      <aside
        className="relative flex h-full w-[300px] max-w-[88vw] flex-col bg-card shadow-overlay animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        onKeyDown={(e) => e.key === 'Escape' && setMobileOpen(false)}
      >
        <div className="flex h-14 items-center justify-between border-b border-border bg-white px-4">
          <BrandLogo />
          <Button
            variant="ghost"
            size="icon"
            className="text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <SidebarBody collapsed={false} onNavigate={() => setMobileOpen(false)} />
        <div className="border-t border-border p-2">
          <SidebarProfile collapsed={false} onNavigate={() => setMobileOpen(false)} />
        </div>
      </aside>
    </div>
  );
}
