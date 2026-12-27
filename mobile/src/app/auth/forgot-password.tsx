import { useState } from 'react';
import { router } from 'expo-router';
import { AuthButton, AuthField, AuthFormFooter, AuthLink, AuthNotice, CustomerAuthLayout } from '../../components/CustomerAuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getAuthErrorMessage, validateEmail } from '../../lib/authErrors';

export default function ForgotPasswordScreen() {
  const { configured, sendPasswordRecovery } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  const submit = async () => {
    setMessage('');
    setError(false);
    if (!validateEmail(email)) {
      setMessage('Enter a valid email address.');
      setError(true);
      return;
    }
    setBusy(true);
    try {
      await sendPasswordRecovery(email);
      setMessage('If an account exists for this email, you will receive a password reset link shortly.');
    } catch (authError) {
      setMessage(getAuthErrorMessage(authError));
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerAuthLayout eyebrow="Account recovery" title="Reset your password" subtitle="We will send a secure recovery link to your email address.">
      {!configured ? <AuthNotice error>Supabase is not configured. Add the project URL and publishable key to mobile/.env.local, then restart Expo.</AuthNotice> : null}
      {message ? <AuthNotice error={error}>{message}</AuthNotice> : null}
      <AuthField
        label="Email address"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        autoCorrect={false}
        editable={!busy}
      />
      <AuthButton label="Send recovery link" onPress={submit} loading={busy} disabled={!configured} />
      <AuthFormFooter>
        <AuthLink label="Return to sign in" onPress={() => router.replace('/auth/login')} />
      </AuthFormFooter>
    </CustomerAuthLayout>
  );
}
