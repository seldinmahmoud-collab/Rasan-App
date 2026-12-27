import { useEffect } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useRoles, type UserRole } from '../context/RoleContext';
import { TypographyText as Text } from './TypographyText';
import { homeColors as palette } from '../theme';

export function RoleGate({ role, children }: React.PropsWithChildren<{ role: UserRole }>) {
  const { loading: authLoading, user } = useAuth();
  const { roles, loading, error, refreshRoles } = useRoles();

  useEffect(() => {
    if (!authLoading && !user) router.replace('/auth/login');
  }, [authLoading, user]);

  if (authLoading || loading) {
    return <View style={styles.center}><ActivityIndicator color={palette.gold} /></View>;
  }
  if (!user) return <View style={styles.center} />;
  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>We could not confirm your account role: {error}</Text>
        <Pressable onPress={() => void refreshRoles()} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  if (!roles.includes(role)) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>This area is available only to {role} accounts.</Text>
        <Pressable onPress={() => router.replace('/(tabs)/account')} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Return to account</Text>
        </Pressable>
      </View>
    );
  }
  return children;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.ivory },
  message: { color: palette.deep, fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 16 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 8, backgroundColor: palette.deep },
  buttonText: { color: palette.ivory, fontSize: 12, fontWeight: '700' },
});
