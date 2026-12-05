import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Type } from '@/constants/theme';

type Props = {
  secondaryLabel?: string;
  onSecondary?: () => void;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
};

export function BottomBar({ secondaryLabel, onSecondary, primaryLabel, onPrimary, primaryDisabled }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {secondaryLabel ? (
        <PressScale onPress={onSecondary} containerStyle={styles.ghost}>
          <Text style={styles.ghostLabel}>{secondaryLabel}</Text>
        </PressScale>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <PressScale
        onPress={onPrimary}
        disabled={primaryDisabled}
        containerStyle={[styles.primary, primaryDisabled && styles.disabled]}>
        <Text style={styles.primaryLabel}>{primaryLabel}</Text>
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: Colors.dark.bg,
  },
  ghost: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  ghostLabel: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  primary: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  primaryLabel: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
});
