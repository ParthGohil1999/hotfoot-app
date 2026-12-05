import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

export function MeshBackground({ vivid = true }: { vivid?: boolean }) {
  const { width, height } = useWindowDimensions();
  const a = useSharedValue(0.4);

  useEffect(() => {
    if (!vivid) {
      a.value = 0.35;
      return;
    }
    a.value = withRepeat(withTiming(0.7, { duration: 16000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [a, vivid]);

  const fade = useAnimatedStyle(() => ({ opacity: a.value }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.blob,
          fade,
          {
            width: width * 0.85,
            height: width * 0.85,
            top: -height * 0.1,
            right: -width * 0.3,
            backgroundColor: 'rgba(59, 130, 246, 0.16)',
          },
        ]}
      />
      <View
        style={[
          styles.blob,
          {
            width: width * 0.7,
            height: width * 0.7,
            bottom: height * 0.14,
            left: -width * 0.32,
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            opacity: vivid ? 0.9 : 0.35,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  blob: {
    position: 'absolute',
    borderRadius: 999,
  },
});
