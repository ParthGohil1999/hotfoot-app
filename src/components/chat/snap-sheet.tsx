import { type ReactNode, useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassSurface } from '@/components/ui/glass-surface';
import { Colors, Type } from '@/constants/theme';

const SPRING = { damping: 22, stiffness: 170, mass: 0.85, overshootClamping: true };
const HALF = 0.46;
const FULL = 0.06;

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
};

export function SnapSheet({ visible, title, onClose, children }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(height);
  const start = useSharedValue(height);
  const scrollY = useSharedValue(0);
  const touchStartY = useSharedValue(0);

  const halfY = height * HALF;
  const fullY = height * FULL;
  const closedY = height;

  const snapTo = (to: number, thenClose?: boolean) => {
    y.value = withSpring(to, SPRING, (done) => {
      if (done && thenClose) runOnJS(onClose)();
    });
  };

  useEffect(() => {
    if (visible) {
      scrollY.value = 0;
      y.value = closedY;
      y.value = withSpring(halfY, SPRING);
    } else {
      y.value = closedY;
    }
  }, [visible, halfY, closedY, y, scrollY]);

  const finishClose = () => snapTo(closedY, true);

  const pan = Gesture.Pan()
    .maxPointers(1)
    .manualActivation(true)
    .onTouchesDown((e) => {
      touchStartY.value = e.allTouches[0]?.absoluteY ?? 0;
    })
    .onTouchesMove((e, manager) => {
      const cur = e.allTouches[0]?.absoluteY ?? touchStartY.value;
      const dy = cur - touchStartY.value;
      const notFull = y.value > fullY + 18;
      if (notFull && Math.abs(dy) > 4) {
        manager.activate();
        return;
      }
      if (!notFull && scrollY.value <= 1 && dy > 8) {
        manager.activate();
        return;
      }
      if (Math.abs(dy) > 10) manager.fail();
    })
    .onStart(() => {
      start.value = y.value;
    })
    .onUpdate((e) => {
      const next = start.value + e.translationY;
      y.value = Math.max(fullY, Math.min(closedY, next));
    })
    .onEnd((e) => {
      const cur = y.value;
      const v = e.velocityY;
      const go = (to: number, bye?: boolean) => {
        y.value = withSpring(to, SPRING, (done) => {
          if (done && bye) runOnJS(onClose)();
        });
      };
      if (v > 800) {
        if (cur > halfY + 20) go(closedY, true);
        else go(halfY);
        return;
      }
      if (v < -800) {
        go(fullY);
        return;
      }
      const midFull = (fullY + halfY) / 2;
      const midClose = (halfY + closedY) / 2;
      if (cur < midFull) go(fullY);
      else if (cur < midClose) go(halfY);
      else go(closedY, true);
    });

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }],
  }));
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [fullY, halfY, closedY], [0.48, 0.34, 0], Extrapolation.CLAMP),
  }));

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={finishClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[styles.dim, dimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={finishClose} accessibilityLabel="Close" />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.sheet, { height, paddingBottom: insets.bottom }, sheetStyle]}>
            <GlassSurface style={styles.glass} interactive tintColor="rgba(28,28,32,0.62)">
              <View style={styles.handleWrap}>
                <View style={styles.grab} />
                <Text style={styles.title}>{title}</Text>
              </View>
              <Animated.ScrollView
                onScroll={onScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                bounces={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollInner}
                style={styles.scroll}>
                {children}
              </Animated.ScrollView>
            </GlassSurface>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.ring,
    overflow: 'hidden',
  },
  glass: {
    flex: 1,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  handleWrap: {
    paddingTop: 8,
    paddingBottom: 4,
    paddingHorizontal: 20,
  },
  grab: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginBottom: 12,
  },
  title: { ...Type.title, color: Colors.dark.text },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 36 },
});
