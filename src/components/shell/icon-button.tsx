import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps } from 'react';

import { IconCircle } from '@/components/ui/icon-circle';
import { Colors } from '@/constants/theme';

type Props = {
  name: ComponentProps<typeof Ionicons>['name'];
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  size?: number;
  color?: string;
  ghost?: boolean;
  accessibilityLabel?: string;
};

export function IconButton({
  name,
  onPress,
  onPressIn,
  onPressOut,
  size = 20,
  color = Colors.dark.text,
  ghost,
  accessibilityLabel,
}: Props) {
  return (
    <IconCircle
      name={name}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      size={size}
      color={color}
      filled={ghost !== false}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
