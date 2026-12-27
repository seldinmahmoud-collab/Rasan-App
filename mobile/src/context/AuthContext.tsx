import { AppState } from 'react-native';
import type { PropsWithChildren } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { emailConfirmationRedirect, passwordRecoveryRedirect } from '../lib/authRedirects';
import { isSupabaseConfigured, requireSupabase } from '../lib/supabase';

type AuthContextValue = {
  configured: boolean;
  loading: boolean;
  user: User | null;
  initializationError: string | null;
  register: (email: string, password: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  sendPasswordRecovery: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [initializationError, setInitializationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let active = true;
    const client = requireSupabase();
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setInitializationError(null);
      setLoading(false);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void client.auth.startAutoRefresh();
      } else {
        void client.auth.stopAutoRefresh();
      }
    });
    void client.auth.startAutoRefresh();

    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setInitializationError('We could not restore your saved sign-in. Please try signing in again.');
      } else {
        setSession(data.session);
      }
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setInitializationError('We could not restore your saved sign-in. Please try signing in again.');
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      appStateSubscription.remove();
      void client.auth.stopAutoRefresh();
    };
  }, []);

  const register = async (email: string, password: string) => {
    const { data, error } = await requireSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: emailConfirmationRedirect },
    });
    if (error) throw error;
    return !data.session;
  };

  const login = async (email: string, password: string) => {
    const { error } = await requireSupabase().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
  };

  const logout = async () => {
    const { error } = await requireSupabase().auth.signOut();
    if (error) throw error;
  };

  const sendPasswordRecovery = async (email: string) => {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: passwordRecoveryRedirect,
    });
    if (error) throw error;
  };

  const updatePassword = async (password: string) => {
    const { error } = await requireSupabase().auth.updateUser({ password });
    if (error) throw error;
  };

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        user: session?.user ?? null,
        initializationError,
        register,
        login,
        logout,
        sendPasswordRecovery,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
