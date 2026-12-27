import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { AuthButton, AuthField, AuthFormFooter, AuthLink, AuthNotice, CustomerAuthLayout } from '../../components/CustomerAuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getAuthErrorMessage, validatePassword } from '../../lib/authErrors';
import { requireSupabase } from '../../lib/supabase';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const { configured, updatePassword } = useAuth();
  const processedCode = useRef<string | null>(null);
  const [verification, setVerification] = useState<{ ok: boolean; message?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formError, setFormError] = useState(false);
  const code = typeof params.code === 'string' ? params.code : null;
  const linkError = typeof params.error === 'string'
    ? (typeof params.error_description === 'string' ? params.error_description : 'This recovery link is invalid or has expired. Request a new one and try again.')
    : null;

  useEffect(() => {
    if (!configured || !code || linkError || processedCode.current === code) return;
    processedCode.current = code;
    let active = true;
    requireSupabase().auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
      if (exchangeError) throw exchangeError;
      if (active) setVerification({ ok: true });
    }).catch((authError: unknown) => {
      if (active) setVerification({ ok: false, message: getAuthErrorMessage(authError) });
    });
    return () => { active = false; };
  }, [code, configured, linkError]);

  const submit = async () => {
    setFormMessage('');
    setFormError(false);
    if (!validatePassword(password)) {
      setFormMessage('Choose a password with at least 8 characters.');
      setFormError(true);
      return;
    }
    if (password !== confirmation) {
      setFormMessage('Your passwords do not match.');
      setFormError(true);
      return;
    }
    setSaving(true);
    try {
      await updatePassword(password);
      router.replace('/(tabs)/account');
    } catch (authError) {
      setFormMessage(getAuthErrorMessage(authError));
      setFormError(true);
      setSaving(false);
    }
  };

  const ready = verification?.ok === true;
  const error = Boolean(verification?.ok === false || formError || !configured || !code || linkError);
  const message = formMessage
    || verification?.message
    || linkError
    || (!configured
      ? 'Authentication is not configured. Contact support or try again later.'
      : code
        ? 'Verifying your recovery link…'
        : 'This recovery link is incomplete or has expired. Request a new one and try again.');

  return (
    <CustomerAuthLayout eyebrow="Account recovery" title="Choose a new password" subtitle="Your new password must be at least 8 characters long.">
      {message ? <AuthNotice error={error}>{message}</AuthNotice> : null}
      {ready && !error ? (
        <>
          <AuthField
            label="New password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!saving}
          />
          <AuthField
            label="Confirm new password"
            value={confirmation}
            onChangeText={setConfirmation}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!saving}
          />
          <AuthButton label="Update password" onPress={submit} loading={saving} />
        </>
      ) : null}
      {error ? (
        <AuthFormFooter>
          <AuthLink label="Request another recovery link" onPress={() => router.replace('/auth/forgot-password')} />
        </AuthFormFooter>
      ) : null}
    </CustomerAuthLayout>
  );
}
