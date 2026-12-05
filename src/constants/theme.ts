import { Platform } from 'react-native';

/**
 * Color is status, not decoration.
 * Aliases (background, accent, …) keep older screens compiling during the restyle.
 */
export const Colors = {
  light: {
    bg: '#08080A',
    bgRaised: '#0E0E11',
    surface: '#17171A',
    surfaceHover: '#1F1F23',
    text: '#F4F4F5',
    textMute: '#8E8E93',
    line: 'rgba(255,255,255,0.08)',
    ring: 'rgba(255,255,255,0.12)',
    info: '#3B82F6',
    infoDim: 'rgba(59,130,246,0.14)',
    warn: '#F59E0B',
    warnDim: 'rgba(245,158,11,0.14)',
    ok: '#22C55E',
    okDim: 'rgba(34,197,94,0.14)',
    danger: '#EF4444',
    dangerDim: 'rgba(239,68,68,0.14)',
    background: '#08080A',
    backgroundElement: '#17171A',
    backgroundSelected: '#1F1F23',
    textSecondary: '#8E8E93',
    accent: '#3B82F6',
    accentMuted: 'rgba(59,130,246,0.18)',
    userBubble: '#1F1F23',
    hairline: 'rgba(255,255,255,0.08)',
    bloom: '#3B82F6',
  },
  dark: {
    bg: '#08080A',
    bgRaised: '#0E0E11',
    surface: '#17171A',
    surfaceHover: '#1F1F23',
    text: '#F4F4F5',
    textMute: '#8E8E93',
    line: 'rgba(255,255,255,0.08)',
    ring: 'rgba(255,255,255,0.12)',
    info: '#3B82F6',
    infoDim: 'rgba(59,130,246,0.14)',
    warn: '#F59E0B',
    warnDim: 'rgba(245,158,11,0.14)',
    ok: '#22C55E',
    okDim: 'rgba(34,197,94,0.14)',
    danger: '#EF4444',
    dangerDim: 'rgba(239,68,68,0.14)',
    background: '#08080A',
    backgroundElement: '#17171A',
    backgroundSelected: '#1F1F23',
    textSecondary: '#8E8E93',
    accent: '#3B82F6',
    accentMuted: 'rgba(59,130,246,0.18)',
    userBubble: '#1F1F23',
    hairline: 'rgba(255,255,255,0.08)',
    bloom: '#3B82F6',
  },
} as const;

export type ThemeColor = keyof typeof Colors.dark;

export const Type = {
  display: { fontSize: 28, fontWeight: '600' as const, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontSize: 17, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  meta: { fontSize: 13, fontWeight: '500' as const, lineHeight: 18 },
  kicker: {
    fontSize: 11,
    fontWeight: '600' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  mono: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
} as const;

export const Radius = {
  card: 12,
  xl: 12,
  lg: 16,
  pill: 999,
  icon: 12,
  iconCircle: 20,
} as const;

export const Motion = {
  spring: { damping: 22, stiffness: 320, mass: 0.38 },
  press: { damping: 28, stiffness: 420, mass: 0.28 },
  duration: 200,
} as const;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
