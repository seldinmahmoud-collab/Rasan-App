import { router } from 'expo-router';
import { useState } from 'react';
import { AuthButton, AuthField, AuthFormFooter, AuthLink, AuthNotice, CustomerAuthLayout } from '../../components/CustomerAuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getAuthErrorMessage, validateEmail } from '../../lib/authErrors';

export default function LoginScreen() {
  const { configured, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    if (!password) {
      setMessage('Enter your password.');
      setError(true);
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
      router.replace('/(tabs)/account');
    } catch (authError) {
      setMessage(getAuthErrorMessage(authError));
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerAuthLayout eyebrow="Welcome back" title="Sign in to RASAN" subtitle="Your equestrian community, all in one place.">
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
        autoComplete="current-password"
        textContentType="password"
        editable={!busy}
      />
      <AuthButton label="Sign in" onPress={submit} loading={busy} disabled={!configured} />
      <AuthFormFooter>
        <AuthLink label="Forgot password?" onPress={() => router.push('/auth/forgot-password')} />
        <AuthLink label="New to RASAN? Create an account" onPress={() => router.push('/auth/register')} />
      </AuthFormFooter>
    </CustomerAuthLayout>
  );
}
