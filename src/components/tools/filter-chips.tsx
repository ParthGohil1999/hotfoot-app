import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

export type FilterChip = { id: string; label: string; count: number };

type Props = {
  chips: FilterChip[];
  value: string;
  onChange: (id: string) => void;
};

export function FilterChips({ chips, value, onChange }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips.map((c) => {
        const on = c.id === value;
        return (
          <Pressable key={c.id} onPress={() => onChange(c.id)} style={[styles.chip, on && styles.on]}>
            {c.count > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{c.count > 99 ? '99' : c.count}</Text>
              </View>
            ) : null}
            <Text style={[styles.label, on && styles.labelOn]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingRight: 8, paddingTop: 10 },
  chip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  on: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.ring },
  label: { ...Type.meta, color: Colors.dark.textMute },
  labelOn: { color: Colors.dark.text, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: -8,
    right: 8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.dark.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: Colors.dark.bg,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
