import { createContext, useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HIDDEN_MODULES, type CurrentAdmin, type LoginInput } from '@abvigor/shared';
import { ApiError, SESSION_EXPIRED_EVENT } from '../lib/api';
import { authService } from '../services/auth.service';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export interface AuthContextValue {
  /** `undefined` while the first check is running, `null` when signed out. */
  admin: CurrentAdmin | null | undefined;
  isLoading: boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  /** True when the admin holds ALL of the given permissions. Super Admin always passes. */
  can: (...permissions: string[]) => boolean;
  signIn: (input: LoginInput) => Promise<CurrentAdmin>;
  signOut: () => Promise<void>;
  setAdmin: (admin: CurrentAdmin | null) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async (): Promise<CurrentAdmin | null> => {
      try {
        return (await authService.me()).data;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const admin = meQuery.data;

  useEffect(() => {
    const onExpired = () => {
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [queryClient]);

  const setAdmin = useCallback(
    (next: CurrentAdmin | null) => queryClient.setQueryData(ME_QUERY_KEY, next),
    [queryClient],
  );

  const signIn = useCallback(
    async (input: LoginInput) => {
      const { data } = await authService.login(input);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      setAdmin(data.admin);
      return data.admin;
    },
    [queryClient, setAdmin],
  );

  const signOut = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Session may already be gone server-side; the local state is cleared regardless.
    }
    setAdmin(null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  }, [queryClient, setAdmin]);

  const value = useMemo<AuthContextValue>(() => {
    const permissions = new Set(admin?.permissions ?? []);
    const isSuperAdmin = Boolean(admin?.isSuperAdmin);
    return {
      admin,
      isLoading: meQuery.isPending,
      isAuthenticated: Boolean(admin),
      isSuperAdmin,
      can: (...required: string[]) => {
        if (!admin || required.some((p) => HIDDEN_MODULES.includes(p.split('.')[0]!))) return false;
        if (isSuperAdmin) return true;
        return required.every((p) => permissions.has(p));
      },
      signIn,
      signOut,
      setAdmin,
    };
  }, [admin, meQuery.isPending, signIn, signOut, setAdmin]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
