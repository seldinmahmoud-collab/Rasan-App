import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { requireSupabase } from '../lib/supabase';

export type UserRole = 'customer' | 'seller' | 'admin';

type RoleContextValue = {
  roles: UserRole[];
  loading: boolean;
  error: string | null;
  refreshRoles: () => Promise<void>;
};

const RoleContext = createContext<RoleContextValue | null>(null);

function parseRoles(value: unknown): UserRole[] {
  if (!Array.isArray(value)) throw new Error('The role response was invalid.');
  const roles = value.map((row): unknown => {
    if (!row || typeof row !== 'object' || !('role' in row)) return null;
    return row.role;
  });
  const parsedRoles: UserRole[] = [];
  for (const role of roles) {
    if (role !== 'customer' && role !== 'seller' && role !== 'admin') {
      throw new Error('The role response contained an unsupported role.');
    }
    parsedRoles.push(role);
  }
  return [...new Set(parsedRoles)];
}

export function RoleProvider({ children }: PropsWithChildren) {
  const { loading: authLoading, user } = useAuth();
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [manualLoading, setManualLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRoles = useCallback(async (userId: string): Promise<UserRole[]> => {
    const { data, error: queryError } = await requireSupabase()
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);
    if (queryError) throw queryError;
    return parseRoles(data);
  }, []);

  const refreshRoles = useCallback(async () => {
    if (!user) {
      setRoles([]);
      setLoadedUserId(null);
      setError(null);
      return;
    }
    setManualLoading(true);
    setError(null);
    try {
      setRoles(await fetchRoles(user.id));
      setLoadedUserId(user.id);
    } catch (loadError) {
      setRoles([]);
      setLoadedUserId(user.id);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setManualLoading(false);
    }
  }, [fetchRoles, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void fetchRoles(user.id).then((nextRoles) => {
      if (!active) return;
      setRoles(nextRoles);
      setLoadedUserId(user.id);
      setError(null);
    }).catch((loadError: unknown) => {
      if (!active) return;
      setRoles([]);
      setLoadedUserId(user.id);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    });
    return () => { active = false; };
  }, [authLoading, fetchRoles, user]);

  const loading = authLoading || manualLoading || Boolean(user && loadedUserId !== user.id);
  const visibleError = user && loadedUserId === user.id ? error : null;

  const value = useMemo(
    () => ({ roles: user ? roles : [], loading, error: visibleError, refreshRoles }),
    [loading, refreshRoles, roles, user, visibleError],
  );
  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRoles() {
  const context = useContext(RoleContext);
  if (!context) throw new Error('useRoles must be used within RoleProvider');
  return context;
}
