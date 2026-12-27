import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { AuthButton, AuthNotice, CustomerAuthLayout } from '../../components/CustomerAuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getAuthErrorMessage } from '../../lib/authErrors';
import { requireSupabase } from '../../lib/supabase';

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const { configured } = useAuth();
  const processedCode = useRef<string | null>(null);
  const [result, setResult] = useState<{ message: string; error: boolean } | null>(null);
  const code = typeof params.code === 'string' ? params.code : null;
  const linkError = typeof params.error === 'string'
    ? (typeof params.error_description === 'string' ? params.error_description : 'This confirmation link is invalid or has expired.')
    : null;

  useEffect(() => {
    if (!configured || !code || linkError || processedCode.current === code) return;
    processedCode.current = code;
    let active = true;
    requireSupabase().auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
      if (exchangeError) throw exchangeError;
      if (active) setResult({ message: 'Your email is confirmed. Your RASAN account is ready.', error: false });
    }).catch((authError: unknown) => {
      if (active) setResult({ message: getAuthErrorMessage(authError), error: true });
    });
    return () => { active = false; };
  }, [code, configured, linkError]);

  const error = result?.error ?? (!configured || !code || Boolean(linkError));
  const busy = Boolean(configured && code && !result && !linkError);
  const message = result?.message
    ?? linkError
    ?? (!configured
      ? 'Authentication is not configured. Contact support or try again later.'
      : code
        ? 'Confirming your email address…'
        : 'This confirmation link is incomplete or has expired.');

  return (
    <CustomerAuthLayout eyebrow="Email confirmation" title="Welcome to RASAN" subtitle="We are verifying your email so your account is ready to use.">
      <AuthNotice error={error}>{message}</AuthNotice>
      {!error ? <AuthButton label={busy ? 'Please wait…' : 'Continue to account'} onPress={() => router.replace('/(tabs)/account')} loading={busy} /> : null}
      {error ? <AuthButton label="Return to sign in" onPress={() => router.replace('/auth/login')} /> : null}
    </CustomerAuthLayout>
  );
}
