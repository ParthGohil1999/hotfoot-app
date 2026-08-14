import { Redirect } from 'expo-router';
import { ActivityIndicator } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { useAuth } from '@/lib/auth/session';

export default function Index() {
  const { session, ready } = useAuth();
  if (!ready) {
    return (
      <ThemedView style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </ThemedView>
    );
  }
  if (!session) return <Redirect href="/(auth)/sign-in" />;
  return <Redirect href="/(app)/chat" />;
}
