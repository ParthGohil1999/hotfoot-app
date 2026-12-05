import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';
import { SurfaceCard, type SurfaceTone } from '@/components/ui/surface-card';

type Props = {
  tone?: SurfaceTone;
  icon?: ComponentProps<typeof Ionicons>['name'];
  title: string;
  body?: string;
  action?: ReactNode;
  onPress?: () => void;
};

const ICON: Record<Exclude<SurfaceTone, 'default'>, string> = {
  info: Colors.dark.info,
  warn: Colors.dark.warn,
  ok: Colors.dark.ok,
  danger: Colors.dark.danger,
};

export function Banner({ tone = 'info', icon, title, body, action, onPress }: Props) {
  const color = tone === 'default' ? Colors.dark.textMute : ICON[tone];
  const inner = (
    <SurfaceCard tone={tone} style={styles.row}>
      <Ionicons name={icon ?? 'information-circle-outline'} size={20} color={color} />
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {body ? <Text style={styles.body}>{body}</Text> : null}
      </View>
      {action}
    </SurfaceCard>
  );
  if (!onPress) return inner;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  copy: { flex: 1, gap: 2 },
  title: { ...Type.title, color: Colors.dark.text },
  body: { ...Type.meta, color: Colors.dark.textMute },
});
