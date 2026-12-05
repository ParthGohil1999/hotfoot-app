import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';
import type { ToolHit } from '@/lib/tools/types';

export type { ToolHit };

export function ToolCallBlock({ hits }: { hits: ToolHit[] }) {
  const [open, setOpen] = useState(true);
  if (!hits.length) return null;

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setOpen((v) => !v)} style={styles.header}>
        <Text style={styles.count}>
          {hits.length} tool call{hits.length === 1 ? '' : 's'}
        </Text>
        <Ionicons
          name={open ? 'chevron-down' : 'chevron-forward'}
          size={14}
          color={Colors.dark.textMute}
        />
      </Pressable>
      {open
        ? hits.map((t, i) => (
            <View key={`${t.name}-${i}`} style={styles.card}>
              <Text style={styles.kicker}>Tool</Text>
              <Text style={styles.name}>{t.name}</Text>
              {t.steps?.length
                ? t.steps.map((s, j) => (
                    <Text key={`${s.action}-${j}`} style={styles.step} numberOfLines={3}>
                      {s.skipped ? 'skipped' : s.ok ? 'ok' : 'fail'} · {s.action}
                      {s.output ? ` — ${s.output.slice(0, 80)}` : ''}
                    </Text>
                  ))
                : (
                  <Text style={styles.out} numberOfLines={8}>
                    {t.output}
                  </Text>
                )}
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  count: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  card: {
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    borderRadius: Radius.card,
    padding: 14,
    gap: 4,
  },
  kicker: { ...Type.kicker, color: Colors.dark.accent },
  name: { ...Type.title, color: Colors.dark.text },
  step: { ...Type.meta, color: Colors.dark.textMute },
  out: { ...Type.mono, color: Colors.dark.textMute, fontFamily: 'ui-monospace' },
});
