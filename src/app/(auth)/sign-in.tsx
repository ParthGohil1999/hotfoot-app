import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubFormCard, HubScreenTip } from '@/components/hub';
import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Colors, Radius, Type } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const { signInGoogle, signInApple } = useAuth();
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);

  async function run(which: 'google' | 'apple', fn: () => Promise<void>) {
    try {
      setBusy(which);
      await fn();
    } catch (e) {
      Alert.alert('Sign-in failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <View style={[styles.inner, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.hero}>
          <View style={styles.mark}>
            <Text style={styles.markText}>W</Text>
          </View>
          <ThemedText type="display" style={styles.word}>
            Wingman
          </ThemedText>
          <Text style={styles.lede}>Private AI on your phone. Sign in with the same account you use in the app.</Text>
        </View>
        <HubFormCard>
          <View style={styles.actions}>
            <Pressable
              disabled={busy != null}
              onPress={() => run('google', signInGoogle)}
              style={styles.google}>
              <Ionicons name="logo-google" size={18} color="#111111" />
              <Text style={styles.googleLabel}>{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</Text>
            </Pressable>
            {Platform.OS === 'ios' ? (
              <Pressable
                disabled={busy != null}
                onPress={() => run('apple', signInApple)}
                style={styles.apple}>
                <Ionicons name="logo-apple" size={20} color={Colors.dark.text} />
                <Text style={styles.appleLabel}>{busy === 'apple' ? 'Opening Apple…' : 'Continue with Apple'}</Text>
              </Pressable>
            ) : null}
          </View>
        </HubFormCard>
        <HubScreenTip text="By continuing you agree to sync flows with the Wingman app." />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  inner: { flex: 1, paddingHorizontal: 24 },
  hero: { flex: 1, justifyContent: 'center' },
  mark: {
    width: 56,
    height: 56,
    borderRadius: Radius.lg,
    backgroundColor: Colors.dark.info,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  markText: { color: '#FFFFFF', fontSize: 26, fontWeight: '800' },
  word: { textAlign: 'left' },
  lede: {
    ...Type.body,
    marginTop: 10,
    color: Colors.dark.textMute,
    maxWidth: 280,
    lineHeight: 22,
  },
  actions: { gap: 12 },
  google: {
    height: 52,
    borderRadius: Radius.card,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleLabel: { color: '#111111', fontSize: 16, fontWeight: '600' },
  apple: {
    height: 52,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  appleLabel: { color: Colors.dark.text, fontSize: 16, fontWeight: '600' },
});
