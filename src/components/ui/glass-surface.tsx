import { type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';

import { Colors } from '@/constants/theme';

function canUseGlass() {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

type Props = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  interactive?: boolean;
  tintColor?: string;
};

/** Semi-opaque liquid glass on iOS 26; ink fallback elsewhere. Use only on chrome, not page fills. */
export function GlassSurface({ children, style, interactive, tintColor }: Props) {
  if (canUseGlass()) {
    return (
      <GlassView
        style={[styles.clip, style]}
        glassEffectStyle="regular"
        isInteractive={interactive}
        colorScheme="dark"
        tintColor={tintColor ?? 'rgba(59,130,246,0.08)'}>
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        tintColor ? { backgroundColor: tintColor, borderColor: 'rgba(255,255,255,0.18)' } : null,
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  fallback: {
    overflow: 'hidden',
    backgroundColor: 'rgba(20,20,24,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.dark.hairline,
  },
});
