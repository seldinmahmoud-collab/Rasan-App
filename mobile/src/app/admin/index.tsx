import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { PageHeader } from '../../components/Marketplace';
import { TypographyText as Text } from '../../components/TypographyText';
import {
  createSupplierAgreementVersion,
  getSellerDocumentUrl,
  listAgreementVersions,
  listPendingHorseSubmissions,
  listPendingSellerApplications,
  listPendingSellerDocuments,
  listRecentAdminAuditLogs,
  reviewHorseSubmission,
  reviewSellerApplication,
  reviewSellerDocument,
  reviewSupplierAgreementVersion,
} from '../../data/sellerAdmin';
import type {
  AgreementVersion,
  AuditLog,
  HorseSubmission,
  SellerApplication,
  SellerDocument,
} from '../../data/sellerAdmin';
import { homeColors as palette } from '../../theme';

type AdminSection = 'applications' | 'documents' | 'horses' | 'agreements' | 'audit';

const sections: { key: AdminSection; title: string }[] = [
  { key: 'applications', title: 'Sellers' },
  { key: 'documents', title: 'Documents' },
  { key: 'horses', title: 'Horses' },
  { key: 'agreements', title: 'Agreements' },
  { key: 'audit', title: 'Audit log' },
];

export default function AdminDashboardScreen() {
  const [section, setSection] = useState<AdminSection>('applications');
  const [applications, setApplications] = useState<SellerApplication[]>([]);
  const [documents, setDocuments] = useState<SellerDocument[]>([]);
  const [horses, setHorses] = useState<HorseSubmission[]>([]);
  const [agreements, setAgreements] = useState<AgreementVersion[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [version, setVersion] = useState('');
  const [agreementContent, setAgreementContent] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => Promise.all([
    listPendingSellerApplications(),
    listPendingSellerDocuments(),
    listPendingHorseSubmissions(),
    listAgreementVersions(),
    listRecentAdminAuditLogs(),
  ]), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextApplications, nextDocuments, nextHorses, nextAgreements, nextAuditLogs] = await fetchData();
      setApplications(nextApplications);
      setDocuments(nextDocuments);
      setHorses(nextHorses);
      setAgreements(nextAgreements);
      setAuditLogs(nextAuditLogs);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    void fetchData().then(([nextApplications, nextDocuments, nextHorses, nextAgreements, nextAuditLogs]) => {
      if (!active) return;
      setApplications(nextApplications);
      setDocuments(nextDocuments);
      setHorses(nextHorses);
      setAgreements(nextAgreements);
      setAuditLogs(nextAuditLogs);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchData]);

  const runAction = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    } finally {
      setBusy(null);
    }
  };

  const createAgreement = async () => {
    if (!version.trim() || !agreementContent.trim()) {
      setError('Enter an agreement version and its complete content.');
      return;
    }
    await runAction('agreement-create', async () => {
      await createSupplierAgreementVersion(version.trim(), agreementContent);
      setVersion('');
      setAgreementContent('');
    });
  };

  const publishAgreement = (item: AgreementVersion) => {
    Alert.alert(
      'Publish reviewed agreement?',
      `Publishing ${item.version} makes it the active version that seller applicants must sign. Confirm that the complete text has received RASAN legal review.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: () => void runAction(`agreement-${item.id}`, () => reviewSupplierAgreementVersion(item.id)),
        },
      ],
    );
  };

  const openDocument = async (item: SellerDocument) => {
    setBusy(item.id);
    setError(null);
    try {
      const url = await getSellerDocumentUrl(item.object_path);
      await Linking.openURL(url);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : String(openError));
    } finally {
      setBusy(null);
    }
  };

  const verifyHorse = (item: HorseSubmission) => {
    setBusy(item.id);
    setError(null);
    void reviewHorseSubmission(item.id, 'verified', decisionNote).then((passportId) => {
      if (!passportId) throw new Error('Verification completed without a passport ID.');
      Alert.alert('Horse verified', `RASAN Digital Horse Passport ID: ${passportId}`);
      return load();
    }).catch((actionError: unknown) => {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    }).finally(() => setBusy(null));
  };

  return (
    <View style={styles.screen}>
      <PageHeader back />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>RASAN ADMINISTRATION</Text>
        <Text variant="display" style={styles.title}>Admin Dashboard</Text>
        <Text style={styles.description}>Seller, document, and horse decisions are recorded in the protected audit log.</Text>
        <View style={styles.summaryRow}>
          <Summary label="Seller applications" count={applications.length} />
          <Summary label="Documents" count={documents.length} />
          <Summary label="Horses" count={horses.length} />
        </View>
        <Pressable
          onPress={() => router.push('/admin/deletion-requests')}
          style={styles.sectionTab}
          accessibilityRole="button"
          accessibilityLabel="Review account deletion requests"
        >
          <Text style={styles.sectionTabText}>Account deletion requests</Text>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionTabs}>
          {sections.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => setSection(item.key)}
              style={[styles.sectionTab, section === item.key && styles.sectionTabSelected]}
              accessibilityRole="tab"
              accessibilityState={{ selected: section === item.key }}
            >
              <Text style={[styles.sectionTabText, section === item.key && styles.sectionTabTextSelected]}>{item.title}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {section === 'applications' ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Pending seller applications</Text>
            <Field label="Decision note (optional)" value={decisionNote} onChangeText={setDecisionNote} multiline />
            {loading ? <Text style={styles.muted}>Loading…</Text> : null}
            {!loading && applications.length === 0 ? <Text style={styles.muted}>No pending seller applications.</Text> : null}
            {applications.map((item) => (
              <View key={item.id} style={styles.record}>
                <Text style={styles.recordTitle}>{item.legal_name}</Text>
                <Text style={styles.recordBody}>{item.business_name || 'Individual seller'} · {item.country_code}</Text>
                <Text style={styles.recordBody}>{item.phone_number}</Text>
                <Text style={styles.muted}>
                  Approval requires the current published Supplier Agreement to have been signed.
                </Text>
                <View style={styles.actions}>
                  <ActionButton
                    label="Approve"
                    disabled={busy !== null}
                    onPress={() => void runAction(item.id, () => reviewSellerApplication(item.id, 'approved', decisionNote))}
                  />
                  <ActionButton
                    label="Reject"
                    secondary
                    disabled={busy !== null}
                    onPress={() => void runAction(item.id, () => reviewSellerApplication(item.id, 'rejected', decisionNote))}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {section === 'documents' ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Pending documents</Text>
            <Field label="Review note (optional)" value={decisionNote} onChangeText={setDecisionNote} multiline />
            {!loading && documents.length === 0 ? <Text style={styles.muted}>No pending documents.</Text> : null}
            {documents.map((item) => (
              <View key={item.id} style={styles.record}>
                <Text style={styles.recordTitle}>{item.document_type}</Text>
                <Text style={styles.recordBody}>{item.file_name} · Seller {item.seller_id}</Text>
                <ActionButton
                  label={busy === item.id ? 'Opening…' : 'Review document'}
                  disabled={busy !== null}
                  secondary
                  onPress={() => void openDocument(item)}
                />
                <View style={styles.actions}>
                  <ActionButton
                    label="Approve"
                    disabled={busy !== null}
                    onPress={() => void runAction(item.id, () => reviewSellerDocument(item.id, 'approved', decisionNote))}
                  />
                  <ActionButton
                    label="Reject"
                    secondary
                    disabled={busy !== null}
                    onPress={() => void runAction(item.id, () => reviewSellerDocument(item.id, 'rejected', decisionNote))}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {section === 'horses' ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Pending horse submissions</Text>
            <Field label="Review note (optional)" value={decisionNote} onChangeText={setDecisionNote} multiline />
            {!loading && horses.length === 0 ? <Text style={styles.muted}>No pending horse submissions.</Text> : null}
            {horses.map((item) => (
              <View key={item.id} style={styles.record}>
                <Text style={styles.recordTitle}>{String(item.horse_data.name ?? 'Horse submission')}</Text>
                <Text style={styles.recordBody}>
                  {String(item.horse_data.breed ?? 'Breed not supplied')} · {item.country_code} · Seller {item.seller_id}
                </Text>
                <Text selectable style={styles.details}>{JSON.stringify(item.horse_data, null, 2)}</Text>
                <View style={styles.actions}>
                  <ActionButton label="Verify horse" disabled={busy !== null} onPress={() => verifyHorse(item)} />
                  <ActionButton
                    label="Reject"
                    secondary
                    disabled={busy !== null}
                    onPress={() => void runAction(item.id, () => reviewHorseSubmission(item.id, 'rejected', decisionNote).then(() => undefined))}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {section === 'agreements' ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Supplier Agreement versions</Text>
            <Text style={styles.warning}>
              Draft text is not available to sellers. Only publish an agreement after RASAN legal review.
            </Text>
            <Field label="Version label" value={version} onChangeText={setVersion} />
            <Field label="Complete agreement text" value={agreementContent} onChangeText={setAgreementContent} multiline />
            <ActionButton label="Save as unreviewed draft" disabled={busy !== null} onPress={() => void createAgreement()} />
            {agreements.map((item) => (
              <View key={item.id} style={styles.record}>
                <Text style={styles.recordTitle}>{item.version} · {item.status.toUpperCase()}</Text>
                <Text style={styles.muted}>SHA-256 {item.content_sha256}</Text>
                {item.status === 'draft' ? (
                  <ActionButton
                    label="Review and publish"
                    disabled={busy !== null}
                    onPress={() => publishAgreement(item)}
                  />
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {section === 'audit' ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Recent administrative actions</Text>
            {!loading && auditLogs.length === 0 ? <Text style={styles.muted}>No audit entries yet.</Text> : null}
            {auditLogs.map((item) => (
              <View key={item.id} style={styles.record}>
                <Text style={styles.recordTitle}>{item.action}</Text>
                <Text style={styles.recordBody}>{item.entity_type} · {item.entity_id ?? 'No entity ID'}</Text>
                <Text style={styles.muted}>{new Date(item.created_at).toLocaleString()} · {item.actor_id}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.footerActions}>
          <Pressable onPress={() => void load()} style={styles.refresh} accessibilityRole="button">
            <Text style={styles.refreshText}>Refresh dashboard</Text>
          </Pressable>
          <Pressable onPress={() => router.replace('/(tabs)/account')} style={styles.refresh} accessibilityRole="button">
            <Text style={styles.refreshText}>Customer account</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function Summary({ label, count }: { label: string; count: number }) {
  return (
    <View style={styles.summary}>
      <Text style={styles.summaryCount}>{count}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionButton, secondary && styles.secondaryButton, disabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ivory },
  content: { padding: 18, paddingBottom: 36, gap: 12 },
  eyebrow: { color: palette.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: palette.deep, fontSize: 31 },
  description: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  summaryRow: { flexDirection: 'row', gap: 8 },
  summary: { flex: 1, minHeight: 70, justifyContent: 'center', padding: 10, backgroundColor: '#F0EBDD', borderRadius: 9 },
  summaryCount: { color: palette.deep, fontSize: 22, fontWeight: '800' },
  summaryLabel: { color: palette.muted, fontSize: 9, lineHeight: 13 },
  error: { color: '#A3382D', fontSize: 12, lineHeight: 18 },
  sectionTabs: { gap: 8, paddingVertical: 6 },
  sectionTab: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 20, backgroundColor: '#EEE8DC' },
  sectionTabSelected: { backgroundColor: palette.deep },
  sectionTabText: { color: palette.deep, fontSize: 11, fontWeight: '700' },
  sectionTabTextSelected: { color: palette.ivory },
  card: { borderWidth: 1, borderColor: palette.border, borderRadius: 12, backgroundColor: '#FFFDF8', padding: 14 },
  heading: { color: palette.deep, fontSize: 19, fontWeight: '700', marginBottom: 8 },
  field: { marginTop: 9 },
  fieldLabel: { color: palette.deep, fontSize: 10, fontWeight: '700', marginBottom: 5 },
  input: { minHeight: 42, borderWidth: 1, borderColor: palette.border, borderRadius: 8, paddingHorizontal: 10, color: palette.deep },
  multiline: { minHeight: 92, paddingTop: 10 },
  record: { borderTopWidth: 1, borderColor: palette.border, paddingTop: 12, marginTop: 12 },
  recordTitle: { color: palette.deep, fontSize: 14, fontWeight: '700' },
  recordBody: { color: palette.deep, fontSize: 11, lineHeight: 17, marginTop: 4 },
  muted: { color: palette.muted, fontSize: 10, lineHeight: 15, marginTop: 6 },
  warning: { color: '#765B26', fontSize: 11, lineHeight: 17, backgroundColor: '#F6EEDB', padding: 9, borderRadius: 7 },
  details: { color: palette.muted, fontSize: 10, lineHeight: 15, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  actionButton: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: palette.deep, paddingHorizontal: 8, marginTop: 9 },
  secondaryButton: { borderWidth: 1, borderColor: palette.deep, backgroundColor: 'transparent' },
  actionButtonText: { color: palette.ivory, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  secondaryButtonText: { color: palette.deep },
  disabled: { opacity: 0.55 },
  footerActions: { flexDirection: 'row', justifyContent: 'space-around' },
  refresh: { paddingVertical: 12, paddingHorizontal: 8 },
  refreshText: { color: palette.deep, fontSize: 11, fontWeight: '700' },
});
