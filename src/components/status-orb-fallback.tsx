import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import type { OrbState } from '@/components/thinking-orb';
import { Colors } from '@/constants/theme';

const TINT: Record<OrbState, string> = {
  shaping: Colors.dark.info,
  composing: Colors.dark.info,
  working: Colors.dark.warn,
  solving: Colors.dark.ok,
  searching: Colors.dark.warn,
  listening: Colors.dark.danger,
  connecting: Colors.dark.info,
  weaving: Colors.dark.info,
  breathing: Colors.dark.textMute,
};

export function StatusOrbFallback({
  state,
  size = 72,
  paused = false,
}: {
  state: OrbState;
  size?: number;
  paused?: boolean;
}) {
  const pulse = useSharedValue(0.55);
  const live =
    !paused &&
    (state === 'listening' || state === 'working' || state === 'composing' || state === 'searching');

  useEffect(() => {
    if (live) {
      pulse.value = withRepeat(
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(0.55, { duration: 280 });
    }
  }, [live, pulse]);

  const halo = useAnimatedStyle(() => ({ opacity: pulse.value * 0.35 }));
  const tint = TINT[state] ?? Colors.dark.info;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          styles.halo,
          halo,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: tint },
        ]}
      />
      <View
        style={[
          styles.core,
          { width: size * 0.42, height: size * 0.42, borderRadius: size, backgroundColor: tint },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { position: 'absolute' },
  core: {},
});
