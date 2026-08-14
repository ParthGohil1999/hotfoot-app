import { Canvas, Circle, Group } from '@shopify/react-native-skia';

export type OrbState = 'working' | 'solving' | 'searching' | 'composing' | 'listening' | 'shaping';

const COLORS: Record<OrbState, string> = {
  working: '#888',
  solving: '#555',
  searching: '#333',
  composing: '#111',
  listening: '#000',
  shaping: '#666',
};

export function StatusOrb({ state, size = 64 }: { state: OrbState; size?: number }) {
  const r = size / 2 - 4;
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group>
        <Circle cx={size / 2} cy={size / 2} r={r} color={COLORS[state]} style="stroke" strokeWidth={2} />
        <Circle cx={size / 2} cy={size / 2} r={r / 3} color={COLORS[state]} />
      </Group>
    </Canvas>
  );
}
