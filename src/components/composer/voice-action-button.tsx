import { useEffect } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Colors, Motion } from '@/constants/theme';
import { impact } from '@/lib/haptics';

/** Match composer iconBtn / legacy send chip. */
const BTN = 36;

type Mode = 'voice' | 'send' | 'stop';

type Props = {
  mode: Mode;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

const BAR_WIDTH = 2;
const BAR_GAP = 2;
const BAR_HEIGHTS = [0.5, 0.88, 0.65, 0.42];

function WaveBar({
  color,
  energy,
  phase,
  base,
}: {
  color: string;
  energy: SharedValue<number>;
  phase: number;
  base: number;
}) {
  const barStyle = useAnimatedStyle(() => {
    const wave = Math.sin(energy.value * Math.PI * 2 + phase);
    const height = 4 + (3 + base * 7) * (0.7 + wave * 0.3);
    return { height };
  });
  return <Animated.View style={[styles.waveBar, { width: BAR_WIDTH, backgroundColor: color }, barStyle]} />;
}

function VoiceWaveGlyph({ color, energy }: { color: string; energy: SharedValue<number> }) {
  return (
    <View style={styles.waveRow}>
      {BAR_HEIGHTS.map((h, i) => (
        <WaveBar key={i} color={color} energy={energy} phase={i * 0.9} base={h} />
      ))}
    </View>
  );
}

export function VoiceActionButton({ mode, disabled, onPress, style }: Props) {
  const scale = useSharedValue(1);
  const energy = useSharedValue(0);

  useEffect(() => {
    if (mode !== 'voice' || disabled) {
      cancelAnimation(energy);
      energy.value = 0;
      return;
    }
    energy.value = withRepeat(
      withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(energy);
  }, [mode, disabled, energy]);

  const shell = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isVoice = mode === 'voice';
  const isSend = mode === 'send';
  const isStop = mode === 'stop';

  const bg = disabled
    ? Colors.dark.surfaceHover
    : isSend
      ? Colors.dark.info
      : isStop
        ? Colors.dark.danger
        : '#FFFFFF';

  const iconColor = disabled ? Colors.dark.textMute : isVoice ? '#0A0A0B' : '#FFFFFF';

  return (
    <Pressable
      disabled={disabled}
      accessibilityLabel={isSend ? 'Send' : isStop ? 'Stop voice session' : 'Voice conversation'}
      onPress={() => {
        if (disabled) return;
        impact(isSend ? 'medium' : 'light');
        if (isVoice) {
          energy.value = withSequence(
            withTiming(2, { duration: 100 }),
            withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }), -1, true),
          );
        }
        scale.value = withSequence(
          withSpring(0.9, { damping: 18, stiffness: 480 }),
          withSpring(1, Motion.press),
        );
        onPress();
      }}
      onPressIn={() => {
        scale.value = withSpring(0.94, { damping: 22, stiffness: 520 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, Motion.press);
      }}>
      <Animated.View style={[styles.wrap, style, shell]}>
        <View
          style={[
            styles.btn,
            { backgroundColor: bg },
            isVoice && !disabled && styles.btnVoice,
            disabled && styles.btnDisabled,
          ]}>
          {isSend ? (
            <Ionicons name="arrow-up" size={18} color={iconColor} />
          ) : isStop ? (
            <Ionicons name="stop" size={15} color={iconColor} />
          ) : (
            <VoiceWaveGlyph color={iconColor} energy={energy} />
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: BTN,
    height: BTN,
    overflow: 'hidden',
  },
  btn: {
    width: BTN,
    height: BTN,
    borderRadius: BTN / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnVoice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BAR_GAP,
    height: 14,
  },
  waveBar: {
    borderRadius: 1,
  },
});
