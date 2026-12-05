import { ThinkingOrb, type OrbState } from '@/components/thinking-orb';

export type { OrbState };

export function StatusOrb({ state, size = 72 }: { state: OrbState; size?: number }) {
  return <ThinkingOrb state={state} size={size >= 40 ? 64 : 20} />;
}
