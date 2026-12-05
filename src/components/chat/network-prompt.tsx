import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Type } from '@/constants/theme';

type Props = {
  message?: string;
  onRetry: () => void;
};

export function NetworkPrompt({ message, onRetry }: Props) {
  return (
    <View style={styles.wrap}>
      <ThemedText style={styles.text}>
        {message ?? 'This needs the internet. Turn on Wi‑Fi or mobile data, then tap Retry.'}
      </ThemedText>
      <Pressable onPress={onRetry} style={styles.btn}>
        <ThemedText style={styles.btnText}>Retry</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    padding: 14,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.dark.line,
    gap: 10,
  },
  text: {
    ...Type.body,
    color: Colors.dark.text,
  },
  btn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.lg,
    backgroundColor: Colors.dark.accent,
  },
  btnText: {
    ...Type.body,
    fontWeight: '600',
    color: '#fff',
  },
});
