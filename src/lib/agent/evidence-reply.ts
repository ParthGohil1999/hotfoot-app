import { getInferenceEngine } from '@/lib/inference';
import type { ChatMessage } from '@/lib/inference/types';
import type { EvidencePack } from '@/lib/agent/evidence';
import { evidenceTexts, isChatEchoChunk, isWeakRagChunk, stripChatStamp } from '@/lib/agent/evidence';
import { generationOptions, type GenSettings } from '@/lib/agent/generation';
import {
  formatEvidenceUserMessage,
  formatMemoryUserMessage,
  formatToolPhraseUserMessage,
  systemForProfile,
} from '@/lib/agent/prompts';
import type { GenProfile } from '@/lib/agent/turn-policy';
import { hideModelPayload, looksLikeCapabilityRefusal, stripThink } from '@/lib/inference/guardrails';
import { modelTier } from '@/lib/models/capabilities';

export async function completeFromEvidence(params: {
  profile: GenProfile;
  question: string;
  pack: EvidencePack;
  slug: string;
  settings: GenSettings;
  customCreative?: string | null;
  qwenTools?: boolean;
  onToken?: (t: string) => void;
  hideStream?: boolean;
}): Promise<string> {
  const tier = modelTier(params.slug);
  let top = params.pack.chunks.find((c) => !isWeakRagChunk(c.text, params.question))?.text?.trim() ?? '';

  if (params.profile === 'factual' || params.profile === 'tool_phrase') {
    if (tier === 'micro' && top) return stripChatStamp(top).slice(0, 280);
  }

  const engine = getInferenceEngine();
  const system = systemForProfile(params.profile, {
    customCreative: params.customCreative,
    qwenTools: params.qwenTools,
    micro: tier === 'micro',
  });

  const userContent =
    params.profile === 'memory'
      ? formatMemoryUserMessage(params.question, params.pack.chunks.map((c) => c.text).join('\n---\n'))
      : params.profile === 'tool_phrase'
        ? formatToolPhraseUserMessage(params.question, top ?? '')
        : formatEvidenceUserMessage(params.question, params.pack.chunks);

  const options = generationOptions(params.profile, params.settings, { slug: params.slug });
  const result = await engine.complete({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ] as ChatMessage[],
    options,
    onToken: params.hideStream ? undefined : params.onToken,
  });

  if (!result.success) {
    return top ? stripChatStamp(top) : '';
  }
  const said = hideModelPayload(stripThink(result.response ?? ''));
  if (said && (isChatEchoChunk(said, params.question) || isWeakRagChunk(said, params.question))) {
    return top ? stripChatStamp(top) : '';
  }
  // Hallucinated "I cannot provide…" despite evidence in front of it — use the evidence.
  if (said && looksLikeCapabilityRefusal(said) && top) {
    return stripChatStamp(top);
  }
  return stripChatStamp(said || top);
}

export function packFromToolFact(fact: string, query: string): EvidencePack {
  return {
    query,
    hasAnswer: Boolean(fact.trim()),
    chunks: fact.trim() ? [{ text: fact.trim(), source: 'web', score: 0.9 }] : [],
  };
}

export { evidenceTexts };
