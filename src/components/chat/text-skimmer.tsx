import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Colors, Type } from '@/constants/theme';

/** Shimmering status label (orbs.jakubantalik.com / assistant-ui), not a progress bar. */
export function TextSkimmer({ text }: { text: string }) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [t]);

  const shine = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 1], [0.35, 1]),
  }));

  return (
    <Animated.Text style={[styles.label, shine]}>{text}</Animated.Text>
  );
}

const styles = StyleSheet.create({
  label: {
    ...Type.meta,
    color: Colors.dark.textMute,
    fontWeight: '600',
  },
});
