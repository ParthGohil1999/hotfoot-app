import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Colors, Type } from '@/constants/theme';

/** Instagram-style: swipe left/right to reveal the clock. Hidden by default. */
export function SwipeStamp({ time, children }: { time: string; children: ReactNode }) {
  const x = useSharedValue(0);

  const shift = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const stampRight = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-56, -8], [1, 0], Extrapolation.CLAMP),
  }));
  const stampLeft = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [8, 56], [0, 1], Extrapolation.CLAMP),
  }));

  const pan = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      x.value = Math.max(-76, Math.min(76, e.translationX));
    })
    .onEnd(() => {
      x.value = withSpring(0, { damping: 22, stiffness: 280 });
    });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={styles.row}>
        <Animated.View style={[styles.stampLeft, stampLeft]} pointerEvents="none">
          <Text style={styles.time}>{time}</Text>
        </Animated.View>
        <Animated.View style={[styles.body, shift]}>{children}</Animated.View>
        <Animated.View style={[styles.stampRight, stampRight]} pointerEvents="none">
          <Text style={styles.time}>{time}</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', width: '100%' },
  body: { flex: 1, minWidth: 0 },
  stampLeft: {
    position: 'absolute',
    left: 0,
    width: 72,
    alignItems: 'flex-start',
    zIndex: 1,
  },
  stampRight: {
    position: 'absolute',
    right: 0,
    width: 72,
    alignItems: 'flex-end',
    zIndex: 1,
  },
  time: { ...Type.meta, color: Colors.dark.textMute, fontVariant: ['tabular-nums'] },
});
