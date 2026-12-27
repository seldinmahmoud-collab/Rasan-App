import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { PageHeader } from '../../components/Marketplace';
import { RoleGate } from '../../components/RoleGate';
import { TypographyText as Text } from '../../components/TypographyText';
import { useAuth } from '../../context/AuthContext';
import { useAppSettings } from '../../context/AppSettings';
import { useRoles } from '../../context/RoleContext';
import {
  getApplicationSignature,
  getPublishedSupplierAgreement,
  listMySellerApplications,
  signSupplierAgreement,
  submitSellerApplication,
} from '../../data/sellerAdmin';
import type { AgreementSignature, AgreementVersion, SellerApplication } from '../../data/sellerAdmin';
import { homeColors as palette } from '../../theme';

export default function SellerApplicationScreen() {
  const { user } = useAuth();
  const { country } = useAppSettings();
  const { roles, refreshRoles } = useRoles();
  const [applications, setApplications] = useState<SellerApplication[]>([]);
  const [agreement, setAgreement] = useState<AgreementVersion | null>(null);
  const [signature, setSignature] = useState<AgreementSignature | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legalName, setLegalName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [signerName, setSignerName] = useState('');
  const [accepted, setAccepted] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user) throw new Error('You must sign in to view seller access.');
    const [nextApplications, activeAgreement] = await Promise.all([
      listMySellerApplications(user.id),
      getPublishedSupplierAgreement(),
    ]);
    const activeApplication = nextApplications[0];
    const nextSignature = activeApplication?.status === 'pending'
      ? await getApplicationSignature(activeApplication.id)
      : null;
    return { nextApplications, activeAgreement, nextSignature };
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { nextApplications, activeAgreement, nextSignature } = await fetchData();
      setApplications(nextApplications);
      setAgreement(activeAgreement);
      setSignature(nextSignature);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    void fetchData().then(({ nextApplications, activeAgreement, nextSignature }) => {
      if (!active) return;
      setApplications(nextApplications);
      setAgreement(activeAgreement);
      setSignature(nextSignature);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchData]);

  const latestApplication = applications[0];
  const isApproved = roles.includes('seller') || latestApplication?.status === 'approved';
  const currentAgreementSigned = Boolean(
    agreement
    && signature
    && signature.agreement_version_id === agreement.id
    && signature.agreement_sha256 === agreement.content_sha256,
  );

  const apply = async () => {
    if (!legalName.trim() || !phoneNumber.trim()) {
      setError('Enter your legal name and phone number to continue.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitSellerApplication({
        legalName: legalName.trim(),
        businessName: businessName.trim(),
        phoneNumber: phoneNumber.trim(),
        countryCode: country.flag,
        registrationNumber: registrationNumber.trim(),
      });
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setBusy(false);
    }
  };

  const signAgreement = async () => {
    if (!latestApplication || !agreement || !accepted || !signerName.trim()) {
      setError('Review the active agreement, enter your name, and confirm acceptance before signing.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signSupplierAgreement({
        applicationId: latestApplication.id,
        agreementVersionId: agreement.id,
        signerName: signerName.trim(),
      });
      await load();
    } catch (signError) {
      setError(signError instanceof Error ? signError.message : String(signError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RoleGate role="customer">
      <View style={styles.screen}>
        <PageHeader back />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>RASAN SELLER ACCESS</Text>
          <Text variant="display" style={styles.title}>Seller application</Text>
          <Text style={styles.description}>
            Seller access is enabled only after RASAN reviews your application and the current Supplier Agreement signature.
          </Text>

          {loading ? <Text style={styles.muted}>Loading your application…</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {isApproved ? (
            <View style={styles.card}>
              <Text style={styles.status}>APPROVED SELLER</Text>
              <Text style={styles.body}>Your account can submit horses and documents for RASAN review.</Text>
              <ActionButton label="Open seller tools" onPress={() => router.push('/seller/submit')} />
              <Pressable
                onPress={() => { void refreshRoles(); void load(); }}
                style={styles.secondaryAction}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryActionText}>Refresh status</Text>
              </Pressable>
            </View>
          ) : latestApplication?.status === 'pending' ? (
            <View style={styles.card}>
              <Text style={styles.status}>APPLICATION PENDING</Text>
              <Text style={styles.body}>RASAN will review your application. Seller tools remain unavailable until approval.</Text>
              {agreement ? (
                <>
                  <Text style={styles.sectionTitle}>RASAN Supplier Agreement · {agreement.version}</Text>
                  <ScrollView style={styles.agreement} nestedScrollEnabled>
                    <Text selectable style={styles.agreementText}>{agreement.content}</Text>
                  </ScrollView>
                  {currentAgreementSigned ? (
                    <Text style={styles.success}>
                      Signed by {signature?.signer_name} on {new Date(signature?.signed_at ?? '').toLocaleDateString()}.
                    </Text>
                  ) : (
                    <>
                      {signature ? (
                        <Text style={styles.notice}>
                          A newer reviewed agreement version is active. Review and sign this version before final approval.
                        </Text>
                      ) : null}
                      <Field label="Full legal name for signature" value={signerName} onChangeText={setSignerName} />
                      <Pressable
                        onPress={() => setAccepted((value) => !value)}
                        style={styles.acceptRow}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: accepted }}
                      >
                        <Text style={styles.checkbox}>{accepted ? '☑' : '□'}</Text>
                        <Text style={styles.body}>
                          I have read and agree to this RASAN Supplier Agreement version.
                        </Text>
                      </Pressable>
                      <ActionButton label="Sign agreement" onPress={() => void signAgreement()} disabled={busy} />
                    </>
                  )}
                </>
              ) : (
                <Text style={styles.notice}>
                  No reviewed Supplier Agreement is published yet. Do not sign an unreviewed draft. RASAN must publish a reviewed version first.
                </Text>
              )}
            </View>
          ) : (
            <>
              {latestApplication?.status === 'rejected' ? (
                <View style={styles.card}>
                  <Text style={styles.status}>APPLICATION REJECTED</Text>
                  <Text style={styles.body}>{latestApplication.decision_reason || 'RASAN did not provide a decision note.'}</Text>
                  <Text style={styles.muted}>You may submit a new application with updated information.</Text>
                </View>
              ) : null}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Apply to become a RASAN seller</Text>
                <Field label="Legal name" value={legalName} onChangeText={setLegalName} />
                <Field label="Business name (optional)" value={businessName} onChangeText={setBusinessName} />
                <Field label="Phone number" value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" />
                <Field label="Registration number (optional)" value={registrationNumber} onChangeText={setRegistrationNumber} />
                <Text style={styles.muted}>Application market: {country.name} ({country.flag})</Text>
                <ActionButton label="Submit application" onPress={() => void apply()} disabled={busy || loading} />
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </RoleGate>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'phone-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType} style={styles.input} />
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, disabled && styles.buttonDisabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ivory },
  content: { padding: 22, paddingBottom: 42, gap: 14 },
  eyebrow: { color: palette.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.7 },
  title: { color: palette.deep, fontSize: 31 },
  description: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  card: { borderWidth: 1, borderColor: palette.border, borderRadius: 13, backgroundColor: '#FFFDF8', padding: 16, marginTop: 6 },
  status: { color: palette.deep, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  body: { color: palette.deep, fontSize: 13, lineHeight: 20, flexShrink: 1 },
  sectionTitle: { color: palette.deep, fontSize: 19, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  agreement: { maxHeight: 210, borderWidth: 1, borderColor: palette.border, borderRadius: 8, padding: 10, marginTop: 6 },
  agreementText: { color: palette.deep, fontSize: 12, lineHeight: 18 },
  success: { color: '#236443', fontSize: 12, lineHeight: 18, marginTop: 12 },
  notice: { color: '#765B26', fontSize: 12, lineHeight: 18, backgroundColor: '#F6EEDB', padding: 10, borderRadius: 8, marginTop: 10 },
  error: { color: '#A3382D', fontSize: 12, lineHeight: 18 },
  muted: { color: palette.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  field: { marginTop: 10 },
  label: { color: palette.deep, fontSize: 11, fontWeight: '700', marginBottom: 6 },
  input: { minHeight: 46, borderWidth: 1, borderColor: palette.border, borderRadius: 8, paddingHorizontal: 12, color: palette.deep, backgroundColor: '#FFFDF8' },
  acceptRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, marginTop: 13 },
  checkbox: { color: palette.deep, fontSize: 19 },
  button: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.deep, borderRadius: 8, paddingHorizontal: 14, marginTop: 14 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: palette.ivory, fontSize: 12, fontWeight: '700' },
  secondaryAction: { paddingVertical: 12, alignItems: 'center' },
  secondaryActionText: { color: palette.deep, fontSize: 12, fontWeight: '700' },
});
