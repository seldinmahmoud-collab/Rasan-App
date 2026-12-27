import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { requireSupabase } from '../lib/supabase';
import { TypographyText as Text } from './TypographyText';
import { homeColors as palette } from '../theme';

type FactorState = {
  factorId: string | null;
  secret: string | null;
  verified: boolean;
  setupPending: boolean;
};

async function readMfaState(): Promise<FactorState> {
  const client = requireSupabase();
  const [{ data: assurance, error: assuranceError }, { data: factors, error: factorsError }] =
    await Promise.all([
      client.auth.mfa.getAuthenticatorAssuranceLevel(),
      client.auth.mfa.listFactors(),
    ]);
  if (assuranceError) throw assuranceError;
  if (factorsError) throw factorsError;
  const verifiedFactor = factors.totp[0];
  const pendingFactor = factors.all.find(
    (item) => item.factor_type === 'totp' && item.status === 'unverified',
  );
  return {
    factorId: verifiedFactor?.id ?? pendingFactor?.id ?? null,
    secret: null,
    verified: assurance.currentLevel === 'aal2',
    setupPending: !verifiedFactor && Boolean(pendingFactor),
  };
}

export function AdminMfaGate({ children }: React.PropsWithChildren) {
  const [factor, setFactor] = useState<FactorState>({
    factorId: null,
    secret: null,
    verified: false,
    setupPending: false,
  });
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setFactor(await readMfaState());
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : String(refreshError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void readMfaState().then((nextFactor) => {
      if (active) setFactor(nextFactor);
    }).catch((readError: unknown) => {
      if (active) setError(readError instanceof Error ? readError.message : String(readError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const enroll = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: enrollError } = await requireSupabase().auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'RASAN Admin',
      });
      if (enrollError) throw enrollError;
      setFactor({ factorId: data.id, secret: data.totp.secret, verified: false, setupPending: true });
    } catch (enrollError) {
      setError(enrollError instanceof Error ? enrollError.message : String(enrollError));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!factor.factorId || !/^\d{6}$/.test(code.trim())) {
      setError('Enter the six-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await requireSupabase().auth.mfa.challengeAndVerify({
        factorId: factor.factorId,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;
      await refresh();
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : String(verifyError));
    } finally {
      setBusy(false);
    }
  };

  const restartEnrollment = async () => {
    if (!factor.factorId || !factor.setupPending) return;
    setBusy(true);
    setError(null);
    try {
      const client = requireSupabase();
      const { error: removeError } = await client.auth.mfa.unenroll({ factorId: factor.factorId });
      if (removeError) throw removeError;
      setFactor({ factorId: null, secret: null, verified: false, setupPending: false });
    } catch (restartError) {
      setError(restartError instanceof Error ? restartError.message : String(restartError));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.gold} /></View>;
  if (factor.verified) return children;

  return (
    <View style={styles.center}>
      <Text variant="display" style={styles.title}>Admin multi-factor authentication</Text>
      <Text style={styles.copy}>
        Administrative tools require a verified authenticator code on this session.
      </Text>
      {factor.secret ? (
        <View style={styles.secretBox}>
          <Text style={styles.copy}>Add this setup key to your authenticator app:</Text>
          <Text selectable style={styles.secret}>{factor.secret}</Text>
        </View>
      ) : null}
      {factor.setupPending && !factor.secret ? (
        <Text style={styles.copy}>
          An earlier authenticator setup was not completed. Restart setup to receive a new key.
        </Text>
      ) : null}
      {!factor.factorId ? (
        <Pressable disabled={busy} onPress={() => void enroll()} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>{busy ? 'Setting up…' : 'Set up authenticator'}</Text>
        </Pressable>
      ) : (
        <>
          {factor.setupPending && !factor.secret ? (
            <Pressable disabled={busy} onPress={() => void restartEnrollment()} style={styles.secondaryButton} accessibilityRole="button">
              <Text style={styles.secondaryButtonText}>{busy ? 'Restarting…' : 'Restart setup'}</Text>
            </Pressable>
          ) : null}
          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="Six-digit code"
            accessibilityLabel="Six-digit authenticator code"
            style={styles.input}
          />
          <Pressable disabled={busy} onPress={() => void verify()} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>{busy ? 'Verifying…' : 'Verify and continue'}</Text>
          </Pressable>
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: palette.ivory },
  title: { color: palette.deep, fontSize: 27 },
  copy: { color: palette.muted, fontSize: 13, lineHeight: 19, marginTop: 10 },
  secretBox: { marginTop: 18, padding: 14, borderRadius: 9, backgroundColor: '#F1EBDD' },
  secret: { color: palette.deep, fontSize: 15, fontWeight: '700', marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderColor: palette.border, borderRadius: 8, marginTop: 20, paddingHorizontal: 14, color: palette.deep, letterSpacing: 4 },
  button: { minHeight: 46, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.deep, borderRadius: 8, marginTop: 14 },
  buttonText: { color: palette.ivory, fontSize: 12, fontWeight: '700' },
  secondaryButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: palette.deep, borderRadius: 8, marginTop: 14 },
  secondaryButtonText: { color: palette.deep, fontSize: 12, fontWeight: '700' },
  error: { color: '#A3382D', fontSize: 12, marginTop: 12 },
});
