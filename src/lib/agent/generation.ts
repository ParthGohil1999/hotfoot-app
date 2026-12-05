import type { CompleteOptions } from '@/lib/inference/types';
import type { GenProfile } from '@/lib/agent/turn-policy';
import { modelTier } from '@/lib/models/capabilities';

export type GenSettings = {
  temperature: number;
  topP: number;
  maxTokens: number;
  repetitionPenalty: number;
  contextStrategy: 'sliding' | 'count' | 'noop';
};

const PROFILES: Record<GenProfile, Partial<CompleteOptions>> = {
  factual: { temperature: 0.15, topP: 0.35, maxTokens: 96 },
  memory: { temperature: 0.2, topP: 0.4, maxTokens: 120 },
  tool_phrase: { temperature: 0.2, topP: 0.4, maxTokens: 80 },
  creative: {},
  none: { maxTokens: 0 },
};

export function generationOptions(
  profile: GenProfile,
  settings: GenSettings,
  opts?: { slug?: string; usedTool?: boolean; offeringTools?: boolean; wantsLongForm?: boolean },
): CompleteOptions {
  const base = PROFILES[profile] ?? {};
  const tier = opts?.slug ? modelTier(opts.slug) : 'capable';

  if (profile === 'none' || tier === 'micro') {
    return { ...settings, maxTokens: 0, temperature: 0.1, topP: 0.3 };
  }

  if (profile === 'creative') {
    const maxTokens = opts?.wantsLongForm
      ? Math.max(settings.maxTokens, tier === 'capable' ? 768 : 256)
      : settings.maxTokens;
    return {
      temperature: settings.temperature,
      topP: settings.topP,
      maxTokens,
      repetitionPenalty: settings.repetitionPenalty,
      contextStrategy: settings.contextStrategy,
    };
  }

  let maxTokens = base.maxTokens ?? settings.maxTokens;
  if (opts?.usedTool) maxTokens = Math.min(maxTokens, 80);
  if (opts?.offeringTools) maxTokens = Math.max(maxTokens, 256);

  return {
    temperature: base.temperature ?? settings.temperature,
    topP: base.topP ?? settings.topP,
    maxTokens,
    repetitionPenalty:
      tier !== 'capable' ? Math.max(settings.repetitionPenalty, 1.22) : settings.repetitionPenalty,
    contextStrategy: settings.contextStrategy,
  };
}

export function skipLlmForProfile(profile: GenProfile, slug: string): boolean {
  const tier = modelTier(slug);
  if (profile === 'none') return true;
  if (tier === 'micro' && (profile === 'factual' || profile === 'tool_phrase' || profile === 'memory')) {
    return true;
  }
  return false;
}
