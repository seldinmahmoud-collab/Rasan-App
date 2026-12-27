import type { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TypographyText as Text } from './TypographyText';
import { homeColors as palette } from '../theme';

export function CustomerAuthLayout({
  eyebrow,
  title,
  subtitle,
  children,
}: PropsWithChildren<{ eyebrow: string; title: string; subtitle: string }>) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <LinearGradient
        colors={['#0B3528', '#06291C', '#171B17']}
        locations={[0, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandMark}>
          <Text style={styles.brandText}>RASAN</Text>
          <View style={styles.brandRule} />
          <Text style={styles.brandCaption}>EQUESTRIAN</Text>
        </View>
        <Text style={styles.eyebrow}>{eyebrow.toUpperCase()}</Text>
        <Text variant="display" style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <View style={styles.formCard}>{children}</View>
        <Text style={styles.footer}>A considered community for the people and passions around equestrian life.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export function AuthField({
  label,
  ...props
}: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...props}
        style={styles.input}
        placeholderTextColor="rgba(255, 242, 217, 0.42)"
        selectionColor={palette.gold}
      />
    </View>
  );
}

export function AuthButton({
  label,
  loading = false,
  disabled = false,
  onPress,
}: {
  label: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[styles.button, (disabled || loading) && styles.buttonDisabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
    >
      {loading ? <ActivityIndicator color={palette.deep} /> : <Text style={styles.buttonText}>{label}</Text>}
    </Pressable>
  );
}

export function AuthLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.linkButton}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

export function AuthNotice({ children, error = false }: PropsWithChildren<{ error?: boolean }>) {
  return (
    <View style={[styles.notice, error && styles.errorNotice]}>
      <Text style={[styles.noticeText, error && styles.errorNoticeText]}>{children}</Text>
    </View>
  );
}

export function AuthFormFooter({ children }: { children: ReactNode }) {
  return <View style={styles.formFooter}>{children}</View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.deep },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 28 },
  brandMark: { alignSelf: 'flex-start', marginBottom: 36 },
  brandText: { color: palette.ivory, fontSize: 27, letterSpacing: 4, fontWeight: '600' },
  brandRule: { height: 1, backgroundColor: palette.gold, marginTop: 4 },
  brandCaption: { color: palette.gold, fontSize: 8, letterSpacing: 3, marginTop: 5, textAlign: 'center' },
  eyebrow: { color: palette.gold, fontSize: 10, fontWeight: '700', letterSpacing: 2 },
  title: { color: palette.ivory, fontSize: 34, lineHeight: 40, marginTop: 8 },
  subtitle: { color: palette.muted, fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 24 },
  formCard: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: 'rgba(11, 53, 40, 0.72)',
    padding: 18,
  },
  field: { marginBottom: 14 },
  fieldLabel: { color: palette.ivory, fontSize: 11, fontWeight: '600', marginBottom: 7 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 9,
    color: palette.ivory,
    fontSize: 14,
    paddingHorizontal: 13,
  },
  button: {
    minHeight: 49,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: palette.gold,
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: palette.deep, fontSize: 13, fontWeight: '700' },
  linkButton: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 8 },
  linkText: { color: palette.gold, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  notice: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 9,
    backgroundColor: 'rgba(217, 182, 117, 0.1)',
    padding: 11,
    marginBottom: 14,
  },
  noticeText: { color: palette.ivory, fontSize: 12, lineHeight: 18 },
  errorNotice: { borderColor: '#B86B5F', backgroundColor: 'rgba(166, 74, 63, 0.16)' },
  errorNoticeText: { color: '#FFD4CB' },
  formFooter: { alignItems: 'center', marginTop: 8 },
  footer: { color: 'rgba(255, 242, 217, 0.58)', fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 22 },
});
