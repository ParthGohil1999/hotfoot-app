import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Type } from '@/constants/theme';

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.heading}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

type RowProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value?: string;
  chevron?: boolean;
  accent?: boolean;
  danger?: boolean;
  last?: boolean;
  onPress?: () => void;
  trailing?: ReactNode;
};

export function SettingsRow({
  icon,
  label,
  value,
  chevron,
  accent,
  danger,
  last,
  onPress,
  trailing,
}: RowProps) {
  const tone = danger ? styles.danger : accent ? styles.accent : styles.label;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.row}>
      <Ionicons name={icon} size={22} color={danger ? Colors.dark.danger : accent ? Colors.dark.accent : Colors.dark.text} />
      <View style={[styles.body, !last && styles.hairline]}>
        <Text style={[styles.label, tone]}>{label}</Text>
        <View style={styles.spacer} />
        {value ? (
          <Text numberOfLines={1} style={styles.value}>
            {value}
          </Text>
        ) : null}
        {trailing}
        {chevron ? <Ionicons name="chevron-forward" size={18} color={Colors.dark.textMute} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  heading: {
    ...Type.meta,
    color: Colors.dark.textMute,
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: Colors.dark.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingLeft: 14,
    gap: 12,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingRight: 14,
    gap: 8,
  },
  hairline: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.dark.line,
  },
  spacer: { flex: 1, minWidth: 8 },
  label: { ...Type.title, color: Colors.dark.text },
  accent: { color: Colors.dark.accent },
  danger: { color: Colors.dark.danger },
  value: { ...Type.body, color: Colors.dark.textMute, maxWidth: '52%', textAlign: 'right' },
});
