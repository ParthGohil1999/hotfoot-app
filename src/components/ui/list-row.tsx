import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconCircle } from '@/components/ui/icon-circle';
import { Colors, Radius, Type } from '@/constants/theme';

type Props = {
  icon?: ComponentProps<typeof Ionicons>['name'];
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  meta?: string;
  trailing?: ReactNode;
  selected?: boolean;
  onPress?: () => void;
};

export function ListRow({ icon, leading, title, subtitle, meta, trailing, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, selected && styles.selected]}>
      {leading ?? (icon ? <IconCircle name={icon} filled /> : null)}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={styles.sub}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Radius.card,
  },
  selected: { backgroundColor: Colors.dark.surfaceHover },
  copy: { flex: 1, gap: 2 },
  title: { ...Type.title, color: Colors.dark.text },
  sub: { ...Type.meta, color: Colors.dark.textMute },
  meta: { ...Type.meta, color: Colors.dark.textMute },
});
