import { useCallback, useEffect, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PageHeader } from '../../components/Marketplace';
import { RoleGate } from '../../components/RoleGate';
import { TypographyText as Text } from '../../components/TypographyText';
import { useAuth } from '../../context/AuthContext';
import { useAppSettings } from '../../context/AppSettings';
import {
  listMyHorseSubmissions,
  listMySellerDocuments,
  submitSellerHorse,
  uploadSellerDocument,
} from '../../data/sellerAdmin';
import type { HorseSubmission, SellerDocument } from '../../data/sellerAdmin';
import { homeColors as palette } from '../../theme';

export default function SellerSubmissionScreen() {
  const { user } = useAuth();
  const { country } = useAppSettings();
  const [horses, setHorses] = useState<HorseSubmission[]>([]);
  const [documents, setDocuments] = useState<SellerDocument[]>([]);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [location, setLocation] = useState('');
  const [documentType, setDocumentType] = useState('');
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!user) throw new Error('You must sign in to view seller submissions.');
    const [nextHorses, nextDocuments] = await Promise.all([
      listMyHorseSubmissions(user.id),
      listMySellerDocuments(user.id),
    ]);
    return { nextHorses, nextDocuments };
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { nextHorses, nextDocuments } = await fetchData();
      setHorses(nextHorses);
      setDocuments(nextDocuments);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    void fetchData().then(({ nextHorses, nextDocuments }) => {
      if (!active) return;
      setHorses(nextHorses);
      setDocuments(nextDocuments);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchData]);

  const submitHorse = async () => {
    if (!name.trim() || !breed.trim()) {
      setError('Enter a horse name and breed before submitting.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitSellerHorse({
        countryCode: country.flag,
        horseData: {
          name: name.trim(),
          breed: breed.trim(),
          age: age.trim(),
          sex: sex.trim(),
          location: location.trim(),
        },
      });
      setName('');
      setBreed('');
      setAge('');
      setSex('');
      setLocation('');
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setBusy(false);
    }
  };

  const chooseDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
    });
    if (!result.canceled) setAsset(result.assets[0]);
  };

  const submitDocument = async () => {
    if (!user || !asset || !documentType.trim()) {
      setError('Choose a document and enter its type before submitting.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await uploadSellerDocument(user.id, documentType.trim(), asset);
      setAsset(null);
      setDocumentType('');
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RoleGate role="seller">
      <View style={styles.screen}>
        <PageHeader back />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>APPROVED SELLER</Text>
          <Text variant="display" style={styles.title}>Seller submissions</Text>
          <Text style={styles.copy}>Submissions are private until an administrator reviews them. A passport ID is created only after verification.</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.card}>
            <Text style={styles.heading}>Submit a horse</Text>
            <Field label="Horse name" value={name} onChangeText={setName} />
            <Field label="Breed" value={breed} onChangeText={setBreed} />
            <Field label="Age (optional)" value={age} onChangeText={setAge} />
            <Field label="Sex (optional)" value={sex} onChangeText={setSex} />
            <Field label="Location (optional)" value={location} onChangeText={setLocation} />
            <Text style={styles.market}>Market: {country.name} ({country.flag})</Text>
            <ActionButton label="Submit horse for review" disabled={busy} onPress={() => void submitHorse()} />
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>Submit a document</Text>
            <Field label="Document type" value={documentType} onChangeText={setDocumentType} />
            <Pressable onPress={() => void chooseDocument()} style={styles.secondaryButton} accessibilityRole="button">
              <Text style={styles.secondaryButtonText}>{asset?.name ?? 'Choose PDF or image'}</Text>
            </Pressable>
            <ActionButton label="Upload document for review" disabled={busy || !asset} onPress={() => void submitDocument()} />
            <Text style={styles.caption}>Private upload · maximum file size 20 MB</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>Horse review status</Text>
            {loading ? <Text style={styles.caption}>Loading submissions…</Text> : null}
            {!loading && horses.length === 0 ? <Text style={styles.caption}>No horses submitted yet.</Text> : null}
            {horses.map((item) => (
              <View key={item.id} style={styles.listItem}>
                <Text style={styles.itemTitle}>{String(item.horse_data.name ?? 'Horse submission')}</Text>
                <Text style={styles.caption}>{item.status.toUpperCase()} · {item.country_code}</Text>
                {item.review_note ? <Text style={styles.caption}>{item.review_note}</Text> : null}
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>Document review status</Text>
            {!loading && documents.length === 0 ? <Text style={styles.caption}>No documents submitted yet.</Text> : null}
            {documents.map((item) => (
              <View key={item.id} style={styles.listItem}>
                <Text style={styles.itemTitle}>{item.document_type} · {item.file_name}</Text>
                <Text style={styles.caption}>{item.status.toUpperCase()}</Text>
                {item.review_note ? <Text style={styles.caption}>{item.review_note}</Text> : null}
              </View>
            ))}
          </View>
          <Pressable onPress={() => void load()} style={styles.refresh} accessibilityRole="button">
            <Text style={styles.refreshText}>Refresh status</Text>
          </Pressable>
        </ScrollView>
      </View>
    </RoleGate>
  );
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (value: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} style={styles.input} />
    </View>
  );
}

function ActionButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.button, disabled && styles.disabled]} accessibilityRole="button">
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ivory },
  content: { padding: 20, paddingBottom: 42, gap: 14 },
  eyebrow: { color: palette.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.7 },
  title: { color: palette.deep, fontSize: 30 },
  copy: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  error: { color: '#A3382D', fontSize: 12, lineHeight: 18 },
  card: { borderWidth: 1, borderColor: palette.border, borderRadius: 12, padding: 15, backgroundColor: '#FFFDF8' },
  heading: { color: palette.deep, fontSize: 18, fontWeight: '700', marginBottom: 7 },
  field: { marginTop: 9 },
  label: { color: palette.deep, fontSize: 11, fontWeight: '700', marginBottom: 5 },
  input: { minHeight: 44, borderWidth: 1, borderColor: palette.border, borderRadius: 8, paddingHorizontal: 11, color: palette.deep },
  market: { color: palette.muted, fontSize: 11, marginTop: 10 },
  button: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.deep, borderRadius: 8, marginTop: 12, paddingHorizontal: 10 },
  disabled: { opacity: 0.55 },
  buttonText: { color: palette.ivory, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  secondaryButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: palette.border, borderRadius: 8, marginTop: 12, paddingHorizontal: 10 },
  secondaryButtonText: { color: palette.deep, fontSize: 12 },
  caption: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 5 },
  listItem: { borderTopWidth: 1, borderColor: palette.border, paddingVertical: 10, marginTop: 7 },
  itemTitle: { color: palette.deep, fontSize: 13, fontWeight: '700' },
  refresh: { paddingVertical: 12, alignItems: 'center' },
  refreshText: { color: palette.deep, fontSize: 12, fontWeight: '700' },
});
