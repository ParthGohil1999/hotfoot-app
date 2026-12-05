import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius } from '@/constants/theme';

type Props = {
  name?: ComponentProps<typeof Ionicons>['name'];
  children?: ReactNode;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  size?: number;
  color?: string;
  filled?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function IconCircle({
  name,
  children,
  onPress,
  onPressIn,
  onPressOut,
  size = 20,
  color = Colors.dark.text,
  filled = true,
  disabled,
  accessibilityLabel,
  style,
}: Props) {
  const inner = children ?? (name ? <Ionicons name={name} size={size} color={color} /> : null);
  const box = [styles.btn, filled && styles.filled, style];

  if (!onPress && !onPressIn) {
    return <View style={box}>{inner}</View>;
  }

  return (
    <PressScale
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      containerStyle={box}>
      {inner}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: Radius.icon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: {
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
});
