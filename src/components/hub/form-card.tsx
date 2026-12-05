import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';

export function HubFormCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function HubFieldLabel({ label }: { label: string }) {
  return <Text style={styles.label}>{label}</Text>;
}

export function HubSectionTitle({ title, count }: { title: string; count?: number }) {
  return (
    <Text style={styles.section}>
      {title}
      {count != null ? ` · ${count}` : ''}
    </Text>
  );
}

export function HubScreenTip({ text }: { text: string }) {
  return <Text style={styles.tip}>{text}</Text>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.surface,
    borderRadius: Radius.card,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  label: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  section: { ...Type.kicker, color: Colors.dark.textMute, marginTop: 4 },
  tip: { ...Type.meta, color: Colors.dark.textMute, opacity: 0.85 },
});
