import { Pressable, StyleSheet, Text } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';

export type StatusKind = 'on-device' | 'thinking' | 'no-model' | 'unpacking' | 'loading';

const COPY: Record<StatusKind, { label: string; color: string; fill: string }> = {
  'on-device': { label: 'On-device', color: Colors.dark.ok, fill: Colors.dark.okDim },
  thinking: { label: 'Thinking', color: Colors.dark.warn, fill: Colors.dark.warnDim },
  'no-model': { label: 'No model', color: Colors.dark.textMute, fill: Colors.dark.surface },
  unpacking: { label: 'Unpacking', color: Colors.dark.info, fill: Colors.dark.infoDim },
  loading: { label: 'Loading model', color: Colors.dark.info, fill: Colors.dark.infoDim },
};

type Props = {
  kind: StatusKind;
  onPress?: () => void;
};

export function StatusPill({ kind, onPress }: Props) {
  const t = COPY[kind] ?? COPY['no-model'];
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.pill, { backgroundColor: t.fill }]}>
      <Text style={[styles.dot, { color: t.color }]}>●</Text>
      <Text style={[styles.label, { color: t.color }]}>{t.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: Radius.pill,
  },
  dot: { fontSize: 8 },
  label: { ...Type.meta, fontWeight: '600' },
});
