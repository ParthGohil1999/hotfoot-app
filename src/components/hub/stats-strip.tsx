import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';

type Props = {
  count: number | string;
  label: string;
  breakdown?: ReactNode;
};

export function HubStatsStrip({ count, label, breakdown }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <Text style={styles.num}>{count}</Text>
        <Text style={styles.label}>{label}</Text>
      </View>
      {breakdown ? <View style={styles.side}>{breakdown}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  main: { gap: 2 },
  num: { fontSize: 32, fontWeight: '700', color: Colors.dark.text, letterSpacing: -1 },
  label: { ...Type.meta, color: Colors.dark.textMute },
  side: { flex: 1, alignItems: 'flex-end', justifyContent: 'flex-end' },
});
