import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

export type SurfaceTone = 'default' | 'info' | 'warn' | 'ok' | 'danger';

type Props = {
  children: ReactNode;
  tone?: SurfaceTone;
  style?: StyleProp<ViewStyle>;
};

const TONE: Record<SurfaceTone, ViewStyle> = {
  default: { backgroundColor: Colors.dark.surface, borderColor: Colors.dark.ring },
  info: { backgroundColor: Colors.dark.infoDim, borderColor: 'rgba(59,130,246,0.4)' },
  warn: { backgroundColor: Colors.dark.warnDim, borderColor: 'rgba(245,158,11,0.4)' },
  ok: { backgroundColor: Colors.dark.okDim, borderColor: 'rgba(34,197,94,0.4)' },
  danger: { backgroundColor: Colors.dark.dangerDim, borderColor: 'rgba(239,68,68,0.4)' },
};

export function SurfaceCard({ children, tone = 'default', style }: Props) {
  return <View style={[styles.card, TONE[tone], style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.card,
    padding: 16,
    borderWidth: 1,
    gap: 6,
  },
});
