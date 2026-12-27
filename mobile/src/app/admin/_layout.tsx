import { Stack } from 'expo-router';
import { AdminMfaGate } from '../../components/AdminMfaGate';
import { RoleGate } from '../../components/RoleGate';

export default function AdminLayout() {
  return (
    <RoleGate role="admin">
      <AdminMfaGate>
        <Stack screenOptions={{ headerShown: false }} />
      </AdminMfaGate>
    </RoleGate>
  );
}
