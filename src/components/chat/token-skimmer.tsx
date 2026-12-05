import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

export function TokenSkimmer() {
  const o = useSharedValue(0.25);

  useEffect(() => {
    o.value = withRepeat(withTiming(0.7, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o]);

  const bar = useAnimatedStyle(() => ({ opacity: o.value }));

  return <Animated.View style={[styles.track, bar]} />;
}

const styles = StyleSheet.create({
  track: {
    height: 8,
    width: 120,
    borderRadius: 4,
    backgroundColor: 'rgba(59,130,246,0.45)',
    marginTop: 10,
  },
});
