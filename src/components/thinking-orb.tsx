import { Platform } from 'react-native';
import { ThinkingOrb as SkiaThinkingOrb } from 'expo-thinking-orbs';

import { StatusOrbFallback } from '@/components/status-orb-fallback';

export type OrbState =
  | 'working'
  | 'searching'
  | 'solving'
  | 'listening'
  | 'connecting'
  | 'weaving'
  | 'composing'
  | 'breathing'
  | 'shaping';

type SkiaState =
  | 'working'
  | 'searching'
  | 'solving'
  | 'listening'
  | 'composing'
  | 'shaping'
  | 'breathing';

const SKIA: Record<OrbState, SkiaState> = {
  working: 'working',
  searching: 'searching',
  solving: 'solving',
  listening: 'listening',
  composing: 'composing',
  shaping: 'shaping',
  breathing: 'breathing',
  connecting: 'shaping',
  weaving: 'composing',
};

type Props = {
  state?: OrbState;
  size?: number;
  speed?: number;
  paused?: boolean;
};

/** RN port of https://orbs.jakubantalik.com — keep size={20} while an LLM is resident. */
export function ThinkingOrb({ state = 'working', size = 20, speed = 1, paused = false }: Props) {
  if (Platform.OS === 'web') {
    return <StatusOrbFallback state={state} size={size} paused={paused} />;
  }
  return (
    <SkiaThinkingOrb
      state={SKIA[state]}
      size={size}
      speed={speed}
      paused={paused}
      theme="dark"
    />
  );
}
