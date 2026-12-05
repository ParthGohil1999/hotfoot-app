import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';
import type { ToolHit } from '@/lib/tools/types';

const ICONS: Record<NonNullable<ToolHit['icon']>, keyof typeof Ionicons.glyphMap> = {
  weather: 'partly-sunny-outline',
  pin: 'location-outline',
  search: 'search-outline',
  http: 'globe-outline',
  tool: 'construct-outline',
  code: 'code-slash-outline',
  mail: 'mail-outline',
  table: 'grid-outline',
};

function resultPreview(hit: ToolHit): string {
  const raw = hit.output ?? '';
  try {
    const j = JSON.parse(raw) as { text?: unknown };
    if (typeof j.text === 'string' && j.text.trim()) return j.text.trim().slice(0, 280);
  } catch {
    /* not json */
  }
  if (/^\s*[{[]/.test(raw)) return (hit.summary || 'Got a result').slice(0, 280);
  const line = (hit.summary || raw).replace(/\s+/g, ' ').trim();
  return line.slice(0, 280);
}

export function ToolLog({ hits }: { hits: ToolHit[] }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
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
        ? hits.map((t, i) => {
            const key = `${t.name}-${i}`;
            const rowOpen = Boolean(expanded[key]);
            return (
              <View key={key} style={styles.card}>
                <Pressable
                  onPress={() => setExpanded((s) => ({ ...s, [key]: !s[key] }))}
                  style={styles.row}>
                  <Ionicons
                    name={ICONS[t.icon ?? 'tool']}
                    size={16}
                    color={Colors.dark.info}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {t.name.replace(/_/g, ' ')}
                    </Text>
                    <Text style={styles.sum} numberOfLines={1}>
                      {resultPreview(t)}
                    </Text>
                  </View>
                  <Ionicons
                    name={rowOpen ? 'chevron-down' : 'chevron-forward'}
                    size={14}
                    color={Colors.dark.textMute}
                  />
                </Pressable>
                {rowOpen ? (
                  <View style={styles.detail}>
                    {t.params && Object.keys(t.params).length ? (
                      <>
                        <Text style={styles.kicker}>Parameters</Text>
                        <Text style={styles.mono}>{JSON.stringify(t.params, null, 2).slice(0, 600)}</Text>
                      </>
                    ) : null}
                    <Text style={styles.kicker}>Result</Text>
                    <Text style={styles.mono} numberOfLines={10}>
                      {resultPreview(t)}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })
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
    padding: 12,
    gap: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { ...Type.meta, color: Colors.dark.text, fontWeight: '700', textTransform: 'capitalize' },
  sum: { ...Type.meta, color: Colors.dark.textMute },
  detail: { gap: 6, paddingTop: 4 },
  kicker: { ...Type.kicker, color: Colors.dark.accent },
  mono: { ...Type.mono, color: Colors.dark.textMute, fontFamily: 'ui-monospace' },
});
