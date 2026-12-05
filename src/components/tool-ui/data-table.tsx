import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Radius, Type } from '@/constants/theme';
import type { DataTableData } from '@/lib/widgets/kinds';

export function DataTableWidget({ data }: { data: DataTableData }) {
  const { width } = useWindowDimensions();
  const stacked = width < 390;
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return data.data;
    const copy = [...data.data];
    copy.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [data.data, sort]);

  if (stacked) {
    return (
      <WidgetChrome kicker="Table" title={data.title}>
        <View style={styles.stack}>
          {rows.map((row, i) => (
            <View key={String(row.id ?? i)} style={styles.card}>
              {data.columns.map((c) => (
                <View key={c.key} style={styles.kv}>
                  <Text style={styles.k}>{c.label}</Text>
                  <Text style={styles.v}>{String(row[c.key] ?? '')}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      </WidgetChrome>
    );
  }

  return (
    <WidgetChrome kicker="Table" title={data.title}>
      <ScrollView horizontal>
        <View>
          <View style={styles.tr}>
            {data.columns.map((c) => (
              <Pressable
                key={c.key}
                onPress={() =>
                  setSort((s) =>
                    s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' },
                  )
                }
                style={[styles.th, c.align === 'right' && styles.rightTh, { minWidth: 88 }]}>
                <Text style={styles.thT}>
                  {c.label}
                  {sort?.key === c.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                </Text>
              </Pressable>
            ))}
          </View>
          {rows.map((row, i) => (
            <View key={String(row.id ?? i)} style={styles.tr}>
              {data.columns.map((c) => (
                <Text
                  key={c.key}
                  style={[styles.td, c.align === 'right' && styles.rightTd, { minWidth: 88 }]}
                  numberOfLines={2}>
                  {String(row[c.key] ?? '')}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.dark.line },
  th: { paddingVertical: 8, paddingRight: 12 },
  thT: { ...Type.kicker, color: Colors.dark.textMute },
  td: { ...Type.body, color: Colors.dark.text, paddingVertical: 10, paddingRight: 12 },
  rightTh: { alignItems: 'flex-end' },
  rightTd: { textAlign: 'right' },
  stack: { gap: 8 },
  card: {
    backgroundColor: Colors.dark.surfaceHover,
    borderRadius: Radius.card,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  k: { ...Type.meta, color: Colors.dark.textMute },
  v: { ...Type.body, color: Colors.dark.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
});
