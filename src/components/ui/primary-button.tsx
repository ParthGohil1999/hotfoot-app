import { ActivityIndicator, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { Colors } from '@/constants/theme';
import { PressScale } from '@/components/ui/press-scale';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'primary' | 'ghost' | 'danger';
  block?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
  variant = 'primary',
  block,
  style,
}: Props) {
  const tone = variant === 'danger' ? styles.danger : variant === 'ghost' ? styles.ghost : styles.primary;
  const text =
    variant === 'danger' ? styles.dangerLabel : variant === 'primary' ? styles.primaryLabel : styles.ghostLabel;

  return (
    <PressScale
      onPress={onPress}
      disabled={disabled || busy}
      containerStyle={[styles.btn, tone, block && styles.block, style]}>
      {busy ? (
        <ActivityIndicator color={variant === 'danger' ? Colors.dark.danger : Colors.dark.text} size="small" />
      ) : (
        <Text style={text}>{label}</Text>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  block: {
    alignSelf: 'stretch',
  },
  primary: {
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  danger: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.28)',
  },
  primaryLabel: {
    color: Colors.dark.text,
    fontSize: 13,
    fontWeight: '600',
  },
  ghostLabel: {
    color: Colors.dark.textMute,
    fontSize: 13,
    fontWeight: '600',
  },
  dangerLabel: {
    color: Colors.dark.danger,
    fontSize: 13,
    fontWeight: '600',
  },
});
