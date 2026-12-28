import { useContext } from 'react';
import { AuthContext, type AuthContextValue } from '../contexts/auth-context';

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Convenience: `const canEdit = usePermission('users.edit')`. */
export function usePermission(...permissions: string[]): boolean {
  const { can } = useAuth();
  return can(...permissions);
}
