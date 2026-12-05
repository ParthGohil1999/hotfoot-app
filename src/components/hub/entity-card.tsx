import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';

type Props = {
  icon: ComponentProps<typeof Ionicons>['name'];
  iconColor: string;
  title: string;
  subtitle?: string;
  meta?: string;
  kindLabel?: string;
  kindColor?: string;
  badge?: string;
  trailing?: ReactNode;
  selected?: boolean;
  selecting?: boolean;
  dimmed?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  footer?: ReactNode;
};

export function HubEntityCard({
  icon,
  iconColor,
  title,
  subtitle,
  meta,
  kindLabel,
  kindColor = Colors.dark.accent,
  badge,
  trailing,
  selected,
  selecting,
  dimmed,
  onPress,
  onLongPress,
  footer,
}: Props) {
  return (
    <PressScale onPress={onPress} onLongPress={onLongPress} containerStyle={styles.press}>
      <View style={[styles.card, selected && styles.cardOn, dimmed && styles.dimmed]}>
        <View style={[styles.iconWrap, { backgroundColor: `${iconColor}20` }]}>
          <Ionicons name={icon} size={22} color={iconColor} />
        </View>
        <View style={styles.copy}>
          {(kindLabel || badge) && (
            <View style={styles.tagRow}>
              {kindLabel ? (
                <View style={[styles.kindPill, { borderColor: `${kindColor}55`, backgroundColor: `${kindColor}14` }]}>
                  <Text style={[styles.kindText, { color: kindColor }]}>{kindLabel.toUpperCase()}</Text>
                </View>
              ) : null}
              {badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badge}</Text>
                </View>
              ) : null}
            </View>
          )}
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.sub} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
          {footer}
        </View>
        {selecting ? (
          <View style={[styles.radio, selected && styles.radioOn]}>
            {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
          </View>
        ) : (
          trailing ?? <Ionicons name="chevron-forward" size={18} color={Colors.dark.textMute} />
        )}
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  press: { borderRadius: Radius.card },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 96,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 12,
  },
  cardOn: { borderColor: Colors.dark.accent, backgroundColor: Colors.dark.surfaceHover },
  dimmed: { opacity: 0.72 },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: Radius.icon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 4 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  kindPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  kindText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: Colors.dark.infoDim,
  },
  badgeText: { fontSize: 9, fontWeight: '800', color: Colors.dark.accent, letterSpacing: 0.5 },
  title: { ...Type.title, color: Colors.dark.text },
  sub: { ...Type.meta, color: Colors.dark.textMute },
  meta: { ...Type.meta, color: Colors.dark.textMute, opacity: 0.85, fontSize: 12 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.dark.textMute,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: Colors.dark.text, backgroundColor: Colors.dark.text },
});
