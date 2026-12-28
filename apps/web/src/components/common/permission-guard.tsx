import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/use-auth';

interface PermissionGuardProps {
  /** Every listed permission must be held. */
  allOf?: string[];
  /** At least one listed permission must be held. */
  anyOf?: string[];
  children: ReactNode;
  /** Rendered instead of children when access is denied. Defaults to nothing (hidden). */
  fallback?: ReactNode;
}

/**
 * Hides UI that the current admin cannot use. This is a UX convenience only:
 * every action is re-checked by the API, so a hidden button is never the
 * sole protection.
 */
export function PermissionGuard({ allOf = [], anyOf, children, fallback = null }: PermissionGuardProps) {
  const { can } = useAuth();
  const allowedAll = allOf.length === 0 || can(...allOf);
  const allowedAny = !anyOf || anyOf.some((p) => can(p));
  return allowedAll && allowedAny ? <>{children}</> : <>{fallback}</>;
}
