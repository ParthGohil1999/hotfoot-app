import {
  detectTurnIntent,
  isActionIntent,
  isCreativeIntent,
  type TurnInput,
  type TurnIntent,
} from '@/lib/intent/detect';

export type KnowledgePolicy = 'none' | 'rag' | 'web' | 'rag_or_web';

export type GenProfile = 'factual' | 'creative' | 'tool_phrase' | 'memory' | 'none';

export type TurnPolicy = {
  intent: TurnIntent;
  reason: string;
  knowledge: KnowledgePolicy;
  allowGenerative: boolean;
  hideStream: boolean;
  genProfile: GenProfile;
  needsNetworkForEvidence: boolean;
};

function knowledgeForIntent(intent: TurnIntent): KnowledgePolicy {
  switch (intent) {
    case 'memory':
      return 'rag';
    case 'factual':
      return 'rag_or_web';
    case 'web_search':
      return 'web';
    case 'docs':
    case 'transcribe':
      return 'rag';
    default:
      return 'none';
  }
}

function genProfileForIntent(intent: TurnIntent, text: string): GenProfile {
  if (intent === 'meta' || intent === 'social') return 'none';
  if (intent === 'memory') return 'memory';
  if (intent === 'factual' || intent === 'web_search') return 'factual';
  if (intent === 'tools' || isActionIntent(intent)) return 'tool_phrase';
  if (intent === 'heavy' || intent === 'code' || isCreativeIntent(text)) return 'creative';
  return 'creative';
}

export function compileTurn(input: TurnInput): TurnPolicy {
  const detected = detectTurnIntent(input);
  const intent = detected.intent;
  const knowledge = knowledgeForIntent(intent);
  const genProfile = genProfileForIntent(intent, input.text ?? '');
  const allowGenerative =
    intent === 'chat' ||
    intent === 'heavy' ||
    intent === 'code' ||
    intent === 'vision' ||
    intent === 'ocr';
  return {
    intent,
    reason: detected.reason,
    knowledge,
    allowGenerative,
    hideStream: knowledge !== 'none' || intent === 'memory' || intent === 'factual' || intent === 'web_search',
    genProfile,
    needsNetworkForEvidence: knowledge === 'web' || knowledge === 'rag_or_web',
  };
}
