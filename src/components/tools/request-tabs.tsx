import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

export const REQUEST_TABS = [
  { id: 'params', label: 'Params' },
  { id: 'auth', label: 'Authorization' },
  { id: 'headers', label: 'Headers' },
  { id: 'body', label: 'Body' },
] as const;

export type RequestTabId = (typeof REQUEST_TABS)[number]['id'];

export function RequestTabs({ value, onChange }: { value: RequestTabId; onChange: (id: RequestTabId) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {REQUEST_TABS.map((t) => {
        const on = t.id === value;
        return (
          <Pressable key={t.id} onPress={() => onChange(t.id)} hitSlop={6} style={styles.tab}>
            <Text style={[styles.label, on && styles.labelOn]}>{t.label}</Text>
            <View style={[styles.line, on && styles.lineOn]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 16,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.ring,
  },
  tab: { paddingTop: 8, minWidth: 64, alignItems: 'center' },
  label: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  labelOn: { color: Colors.dark.text },
  line: { marginTop: 8, height: 2, width: '100%', borderRadius: 1, backgroundColor: 'transparent' },
  lineOn: { backgroundColor: Colors.dark.text },
});
