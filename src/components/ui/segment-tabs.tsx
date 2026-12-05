import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

export type Segment = { id: string; label: string; count?: number };

type Props = {
  segments: Segment[];
  value: string;
  onChange: (id: string) => void;
};

export function SegmentTabs({ segments, value, onChange }: Props) {
  return (
    <View style={styles.row}>
      {segments.map((s) => {
        const on = s.id === value;
        return (
          <Pressable key={s.id} onPress={() => onChange(s.id)} style={[styles.pill, on && styles.on]}>
            <Text style={[styles.label, on && styles.labelOn]}>{s.label}</Text>
            {s.count != null ? <Text style={[styles.count, on && styles.labelOn]}>{s.count}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    flex: 1,
    minHeight: 32,
    borderRadius: 8,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
  },
  on: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.ring },
  label: { ...Type.meta, color: Colors.dark.textMute },
  labelOn: { color: Colors.dark.text, fontWeight: '600' },
  count: { ...Type.meta, color: Colors.dark.textMute },
});
