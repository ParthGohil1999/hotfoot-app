import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Colors, Type } from '@/constants/theme';

type Props = {
  progress: number;
  stage: string;
  detail?: string;
  onStop?: () => void;
};

export function ProgressEmbed({ progress, stage, detail, onStop }: Props) {
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.wrap}>
      <View style={styles.barRow}>
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
        </View>
      </View>
      <View style={styles.meta}>
        <Text style={styles.stage}>{stage}</Text>
        <Text style={styles.pct}>{Math.round(pct * 100)}%</Text>
      </View>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {onStop ? (
        <Pressable onPress={onStop} hitSlop={12} accessibilityLabel="Stop download" style={styles.stopRow}>
          <Ionicons name="stop-circle" size={18} color={Colors.dark.danger} />
          <Text style={styles.stopLabel}>Stop</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.dark.surfaceHover,
    overflow: 'hidden',
  },
  fill: { height: 6, backgroundColor: Colors.dark.info, borderRadius: 3 },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingRight: 12,
  },
  stopLabel: { ...Type.meta, color: Colors.dark.danger, fontWeight: '700' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  stage: { ...Type.meta, color: Colors.dark.textMute, flex: 1, paddingRight: 8 },
  pct: { ...Type.meta, color: Colors.dark.text },
  detail: { ...Type.meta, color: Colors.dark.textMute },
});
