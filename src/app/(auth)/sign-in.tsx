import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';

export default function SignInScreen() {
  const { signInGoogle, signInApple } = useAuth();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    try {
      setBusy(true);
      await fn();
    } catch (e) {
      Alert.alert('Sign-in failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ThemedView style={styles.wrap}>
      <ThemedText type="title">Wingman</ThemedText>
      <ThemedText type="small">On-device brain. Sign in to continue.</ThemedText>
      <Pressable
        disabled={busy}
        onPress={() => run(signInGoogle)}
        style={styles.btn}>
        <ThemedText>Continue with Google</ThemedText>
      </Pressable>
      {Platform.OS === 'ios' ? (
        <Pressable disabled={busy} onPress={() => run(signInApple)} style={styles.btn}>
          <ThemedText>Continue with Apple</ThemedText>
        </Pressable>
      ) : null}
      <ThemedText type="small">
        Chat stays on this phone. Login is only for your account and the tool shop.
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  btn: { padding: Spacing.three, borderRadius: 12, backgroundColor: '#eee' },
});
