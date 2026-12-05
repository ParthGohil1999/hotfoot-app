import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';
import { selection } from '@/lib/haptics';

export type HubFilterChip = {
  id: string;
  label: string;
  count?: number;
  icon?: ComponentProps<typeof Ionicons>['name'];
  tint?: string;
};

type Props = {
  chips: HubFilterChip[];
  value: string;
  onChange: (id: string) => void;
};

export function HubFilterChips({ chips, value, onChange }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips.map((c) => {
        const on = c.id === value;
        const tint = c.tint ?? Colors.dark.text;
        return (
          <Pressable
            key={c.id}
            onPress={() => {
              selection();
              onChange(c.id);
            }}
            style={[styles.chip, on && { borderColor: tint, backgroundColor: `${tint}18` }]}>
            {c.icon ? <Ionicons name={c.icon} size={15} color={on ? tint : Colors.dark.textMute} /> : null}
            <Text style={[styles.label, on && { color: Colors.dark.text, fontWeight: '700' }]}>{c.label}</Text>
            {c.count != null && c.count > 0 ? (
              <View style={[styles.count, on && { backgroundColor: tint }]}>
                <Text style={[styles.countText, on && styles.countTextOn]}>
                  {c.count > 99 ? '99+' : c.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  label: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  count: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: Colors.dark.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, fontWeight: '700', color: Colors.dark.textMute },
  countTextOn: { color: '#08080A' },
});
