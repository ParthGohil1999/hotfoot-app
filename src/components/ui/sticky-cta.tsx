import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Type } from '@/constants/theme';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
};

export function StickyCta({ label, onPress, disabled, busy }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <PressScale
        onPress={onPress}
        disabled={disabled || busy}
        containerStyle={[styles.btn, (disabled || busy) && styles.disabled]}>
        {busy ? <ActivityIndicator color={Colors.dark.text} /> : <Text style={styles.label}>{label}</Text>}
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 8, backgroundColor: Colors.dark.bg },
  btn: {
    minHeight: 36,
    borderRadius: 8,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  label: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
});
