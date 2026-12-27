import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { PageHeader } from '../../components/Marketplace';
import { TypographyText as Text } from '../../components/TypographyText';
import {
  listPendingAccountDeletionRequests,
  reviewAccountDeletionRequest,
} from '../../data/accountDeletion';
import type {
  AccountDeletionDecision,
  AccountDeletionRequest,
} from '../../data/accountDeletion';
import { homeColors as palette } from '../../theme';

export default function AccountDeletionRequestsScreen() {
  const [requests, setRequests] = useState<AccountDeletionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRequests(await listPendingAccountDeletionRequests());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const runReview = async (
    request: AccountDeletionRequest,
    decision: AccountDeletionDecision,
  ) => {
    setBusy(request.id);
    setError(null);
    try {
      await reviewAccountDeletionRequest(request.id, decision);
      setRequests((current) => current.filter((item) => item.id !== request.id));
      Alert.alert(
        'Review recorded',
        decision === 'requires_manual_action'
          ? 'Flagged for separate manual/legal processing. No account or records were deleted.'
          : 'The request was rejected. No account or records were deleted.',
      );
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : String(reviewError));
    } finally {
      setBusy(null);
    }
  };

  const confirmReview = (
    request: AccountDeletionRequest,
    decision: AccountDeletionDecision,
  ) => {
    const manualAction = decision === 'requires_manual_action';
    Alert.alert(
      manualAction ? 'Flag for manual processing?' : 'Reject this request?',
      manualAction
        ? 'This records a review decision only. It does not delete the Auth account or related records. Confirm retention and legal-hold requirements before any manual action.'
        : 'This records a rejection only. It does not delete the Auth account or related records.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: manualAction ? 'Flag for manual review' : 'Reject request',
          style: manualAction ? 'default' : 'destructive',
          onPress: () => { void runReview(request, decision); },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <PageHeader back />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>RASAN ADMINISTRATION</Text>
        <Text variant="display" style={styles.title}>Account deletion requests</Text>
        <Text style={styles.warning}>
          Review actions do not delete accounts or records. Follow approved RASAN retention and legal-hold procedures before any separate manual processing.
        </Text>
        {loading ? <ActivityIndicator color={palette.gold} accessibilityLabel="Loading requests" /> : null}
        {error ? (
          <View>
            <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            <ActionButton label="Try again" onPress={() => void load()} disabled={busy !== null} secondary />
          </View>
        ) : null}
        {!loading && !error && requests.length === 0 ? (
          <Text style={styles.muted}>No pending account-deletion requests.</Text>
        ) : null}
        {requests.map((request) => (
          <View key={request.id} style={styles.record}>
            <Text style={styles.recordTitle}>Request {request.id}</Text>
            <Text selectable style={styles.recordBody}>User ID: {request.user_id}</Text>
            <Text style={styles.muted}>
              Submitted {new Date(request.requested_at).toLocaleString()}
            </Text>
            <View style={styles.actions}>
              <ActionButton
                label={busy === request.id ? 'Saving…' : 'Flag for manual review'}
                onPress={() => confirmReview(request, 'requires_manual_action')}
                disabled={busy !== null}
              />
              <ActionButton
                label="Reject"
                onPress={() => confirmReview(request, 'rejected')}
                disabled={busy !== null}
                secondary
              />
            </View>
          </View>
        ))}
        <Pressable onPress={() => void load()} style={styles.refresh} accessibilityRole="button">
          <Text style={styles.refreshText}>Refresh requests</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionButton, secondary && styles.secondaryButton, disabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy: disabled }}
    >
      <Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ivory },
  content: { padding: 18, paddingBottom: 36, gap: 12 },
  eyebrow: { color: palette.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: palette.deep, fontSize: 28 },
  warning: { color: '#765B26', fontSize: 11, lineHeight: 17, backgroundColor: '#F6EEDB', padding: 10, borderRadius: 8 },
  error: { color: '#A3382D', fontSize: 12, lineHeight: 18 },
  muted: { color: palette.muted, fontSize: 10, lineHeight: 15, marginTop: 6 },
  record: { borderWidth: 1, borderColor: palette.border, borderRadius: 10, backgroundColor: '#FFFDF8', padding: 13 },
  recordTitle: { color: palette.deep, fontSize: 12, fontWeight: '700' },
  recordBody: { color: palette.deep, fontSize: 10, lineHeight: 15, marginTop: 5 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 5 },
  actionButton: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: palette.deep, paddingHorizontal: 8, marginTop: 8 },
  secondaryButton: { borderWidth: 1, borderColor: palette.deep, backgroundColor: 'transparent' },
  actionButtonText: { color: palette.ivory, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  secondaryButtonText: { color: palette.deep },
  disabled: { opacity: 0.55 },
  refresh: { minHeight: 42, justifyContent: 'center', alignItems: 'center' },
  refreshText: { color: palette.deep, fontSize: 11, fontWeight: '700' },
});
