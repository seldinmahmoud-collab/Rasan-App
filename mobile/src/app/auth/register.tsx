import { router } from 'expo-router';
import { useState } from 'react';
import { AuthButton, AuthField, AuthFormFooter, AuthLink, AuthNotice, CustomerAuthLayout } from '../../components/CustomerAuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getAuthErrorMessage, validateEmail, validatePassword } from '../../lib/authErrors';

export default function RegisterScreen() {
  const { configured, register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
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
    if (!validatePassword(password)) {
      setMessage('Choose a password with at least 8 characters.');
      setError(true);
      return;
    }
    if (password !== confirmation) {
      setMessage('Your passwords do not match.');
      setError(true);
      return;
    }
    setBusy(true);
    try {
      const needsConfirmation = await register(email, password);
      if (needsConfirmation) {
        setMessage('Your account is almost ready. Check your email and follow the confirmation link to continue.');
      } else {
        router.replace('/(tabs)/account');
      }
    } catch (authError) {
      setMessage(getAuthErrorMessage(authError));
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerAuthLayout eyebrow="Join the community" title="Create your account" subtitle="Begin your RASAN experience with a few simple details.">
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
      <AuthField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!busy}
      />
      <AuthField
        label="Confirm password"
        value={confirmation}
        onChangeText={setConfirmation}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!busy}
      />
      <AuthButton label="Create account" onPress={submit} loading={busy} disabled={!configured} />
      <AuthFormFooter>
        <AuthLink label="Already have an account? Sign in" onPress={() => router.replace('/auth/login')} />
      </AuthFormFooter>
    </CustomerAuthLayout>
  );
}
