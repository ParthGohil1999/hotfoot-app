import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { GlassSurface } from '@/components/ui/glass-surface';
import { Colors, Radius, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';

export function WidgetChrome({
  children,
  kicker,
  title,
}: {
  children: ReactNode;
  kicker?: string;
  title?: string;
}) {
  return (
    <View style={styles.card}>
      {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {children}
    </View>
  );
}

/** Compact row, closed until tapped. */
export function Fold({
  label,
  hint,
  leading,
  defaultOpen = false,
  chevron = true,
  bordered = true,
  children,
}: {
  label: string;
  hint?: string;
  leading?: ReactNode;
  defaultOpen?: boolean;
  chevron?: boolean;
  bordered?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const inner = (
    <>
      <Pressable
        onPress={() => {
          impact('light');
          setOpen((v) => !v);
        }}
        style={[styles.head, !bordered && styles.headBare]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={label}>
        {leading}
        <View style={styles.meta}>
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
          {!open && hint ? (
            <Text style={styles.hint} numberOfLines={1}>
              {hint}
            </Text>
          ) : null}
        </View>
        {chevron ? (
          <Ionicons
            name={open ? 'chevron-down' : 'chevron-forward'}
            size={16}
            color={Colors.dark.textMute}
          />
        ) : null}
      </Pressable>
      {open ? <View style={[styles.body, !bordered && styles.bodyOpen]}>{children}</View> : null}
    </>
  );
  if (!bordered) {
    return <View style={styles.fold}>{inner}</View>;
  }
  return (
    <GlassSurface style={styles.fold} tintColor="rgba(22,22,28,0.72)">
      {inner}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    padding: 14,
    gap: 8,
    alignSelf: 'stretch',
  },
  kicker: { ...Type.kicker, color: Colors.dark.accent },
  title: { ...Type.title, color: Colors.dark.text },
  fold: {
    borderRadius: Radius.card,
    alignSelf: 'stretch',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 48,
  },
  headBare: {
    paddingHorizontal: 0,
    paddingVertical: 6,
    minHeight: 36,
    gap: 8,
  },
  meta: { flex: 1, gap: 1 },
  label: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  hint: { ...Type.meta, color: Colors.dark.textMute },
  body: {
    paddingHorizontal: 10,
    paddingBottom: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.ring,
    paddingTop: 10,
  },
  bodyOpen: {
    borderTopWidth: 0,
    paddingTop: 4,
    paddingHorizontal: 0,
  },
});
