import { describe, expect, it } from 'vitest';

import { compileTurn } from '@/lib/agent/turn-policy';
import { gatherEvidence, isChatEchoChunk, isWeakRagChunk, lexicalOverlap, rerankRagHits, scoreEvidencePack, stripChatStamp } from '@/lib/agent/evidence';
import { isOfflineToolOutput, isWebSetupOutput, toolNeedsNetwork } from '@/lib/agent/network';
import { verifyEmojiDensity, verifyLanguageMatch, verifyReply } from '@/lib/agent/verify';
import { looksLikeFactualAsk, looksLikeLiveFact, looksLikeMetaAsk, wantsLongForm } from '@/lib/intent/detect';
import { detectTurnIntent } from '@/lib/intent/detect';
import { modelTier, shouldHideStream } from '@/lib/models/capabilities';

describe('factual intent', () => {
  it('classifies what is questions', () => {
    expect(looksLikeFactualAsk('Can you please tell me what is vertiover 16?')).toBe(true);
    expect(detectTurnIntent({ text: 'what is vertiover 16?' }).intent).toBe('factual');
  });

  it('classifies meta asks', () => {
    expect(looksLikeMetaAsk('What can you do for me?')).toBe(true);
    expect(detectTurnIntent({ text: 'What can you do for me?' }).intent).toBe('meta');
  });

  it('does not classify creative as factual', () => {
    expect(looksLikeFactualAsk('write a poem about the moon')).toBe(false);
  });

  it('does not treat casual check-ins as factual lookups', () => {
    expect(looksLikeFactualAsk("What's going on?")).toBe(false);
    expect(looksLikeLiveFact("What's going on?")).toBe(false);
    expect(detectTurnIntent({ text: "What's going on?" }).intent).toBe('social');
    expect(looksLikeFactualAsk('what is pentosec?')).toBe(true);
  });

  it('routes Whats-typo stock asks as live web search', () => {
    const q = 'Whats is the apple stock price today?';
    expect(looksLikeLiveFact(q)).toBe(true);
    expect(detectTurnIntent({ text: q }).intent).toBe('web_search');
  });
});

describe('network helpers', () => {
  it('detects offline tool output', () => {
    expect(isOfflineToolOutput('web_search needs the internet. You\'re offline.')).toBe(true);
    expect(toolNeedsNetwork({ needsNetwork: true, output: 'ok' })).toBe(true);
    expect(isWebSetupOutput('Live search needs a Tavily API key. Paste it in Settings.')).toBe(true);
  });
});

describe('chat echo filter', () => {
  it('rejects RAG chunks that mirror the user question', () => {
    const echo = '[2026-08-23 16:35] You: What is vertiover 16?';
    expect(isChatEchoChunk(echo, 'what is vertiover 16?')).toBe(true);
    expect(scoreEvidencePack('what is vertiover 16?', [{ text: echo, source: 'rag', score: 0.9 }])).toBe(false);
  });

  it('rejects prior Wingman refusal rows in RAG', () => {
    const refusal = '[2026-08-23 16:51] Wingman: I can only answer from what I know in this chat or from a tool result.';
    expect(isWeakRagChunk(refusal, 'what is vertiover 16?')).toBe(true);
    expect(stripChatStamp(refusal)).toBe('I can only answer from what I know in this chat or from a tool result.');
  });

  it('keeps assistant RAG chunks with real facts', () => {
    const fact = '[2026-08-23 16:35] Wingman: Pentosec is a brand name for pantoprazole.';
    expect(isWeakRagChunk(fact, 'what is pentosec?')).toBe(false);
  });
});

describe('gatherEvidence web required', () => {
  it('does not treat RAG-only hits as sufficient when requireWeb', async () => {
    const pack = await gatherEvidence({
      query: 'what is vertiover 16?',
      ragHits: [{ content: '[2026-08-23 16:51] Wingman: I can only answer from what I know.', score: 0.5 }],
      toolsEnabled: false,
      requireWeb: true,
    });
    expect(pack.hasAnswer).toBe(false);
    expect(pack.missReason).toBe('tools_off');
  });
});

describe('gatherEvidence misses', () => {
  it('reports tools_off when tools disabled', async () => {
    const pack = await gatherEvidence({
      query: 'what is vertiover 16?',
      toolsEnabled: false,
      requireWeb: true,
    });
    expect(pack.hasAnswer).toBe(false);
    expect(pack.missReason).toBe('tools_off');
  });

  it('treats offline web text as needsNetwork', async () => {
    const pack = await gatherEvidence({
      query: 'what is vertiover 16?',
      toolsEnabled: true,
      requireWeb: true,
      webTool: { name: 'web_search' } as never,
      runWebSearch: async () => 'web_search needs the internet. You\'re offline.',
    });
    expect(pack.hasAnswer).toBe(false);
    expect(pack.needsNetwork).toBe(true);
  });
});

describe('long form creative', () => {
  it('detects essay requests', () => {
    expect(wantsLongForm('Alright write me a 200 words of essay on AI', 'heavy')).toBe(true);
    expect(wantsLongForm('Write me a 100 words of essay on LLM', 'heavy')).toBe(true);
    expect(wantsLongForm('write 100 word of essay on AI')).toBe(true);
  });
});

describe('turn policy', () => {
  it('requires evidence for factual turns', () => {
    const p = compileTurn({ text: 'what is vertiover 16?' });
    expect(p.intent).toBe('factual');
    expect(p.knowledge).toBe('rag_or_web');
    expect(p.hideStream).toBe(true);
    expect(p.genProfile).toBe('factual');
  });

  it('allows creative generative chat', () => {
    const p = compileTurn({ text: 'write a 300 word essay on kindness' });
    expect(p.intent).toBe('heavy');
    expect(p.allowGenerative).toBe(true);
    expect(p.genProfile).toBe('creative');
  });
});

describe('model tiers', () => {
  it('treats sub-1B models as micro (tiny)', () => {
    expect(modelTier('qwen3-0-6b-q')).toBe('micro');
    expect(modelTier('lfm2-5-350m-q')).toBe('micro');
    expect(modelTier('hammer2-0-5b-q')).toBe('micro');
    expect(shouldHideStream('qwen3-0-6b-q', { knowledge: 'none' })).toBe(true);
  });

  it('treats 1B+ models as capable', () => {
    expect(modelTier('qwen3-1-7b-q')).toBe('capable');
    expect(modelTier('lfm2-5-1-2b-q')).toBe('capable');
    expect(modelTier('llama3-2-1b-q')).toBe('capable');
    expect(modelTier('hammer2-1-5b-q')).toBe('capable');
    expect(shouldHideStream('qwen3-1-7b-q', { knowledge: 'none', intent: 'chat' })).toBe(false);
  });

  it('treats hammer 0.5B as micro but hammer 1.5B as capable', () => {
    expect(modelTier('hammer2-0-5b-q')).toBe('micro');
    expect(modelTier('hammer2-1-5b-q')).toBe('capable');
  });
});

describe('evidence rerank', () => {
  it('scores overlap with query', () => {
    const chunks = rerankRagHits('vertiover release', [
      { content: 'Vertiover 16 is a software version mentioned in docs.', score: 0.4 },
    ]);
    expect(chunks.length).toBe(1);
    expect(scoreEvidencePack('vertiover release', chunks)).toBe(true);
    expect(lexicalOverlap('vertiover 16', chunks[0]!.text)).toBeGreaterThan(0.2);
  });
});

describe('verify', () => {
  it('rejects language drift', () => {
    expect(verifyLanguageMatch('what is vertiover', 'VertIOVER adalah versi terbaru')).toEqual({
      ok: false,
      reason: 'language_drift',
    });
  });

  it('rejects emoji junk', () => {
    expect(verifyEmojiDensity('Hello 🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉')).toEqual({
      ok: false,
      reason: 'emoji_density',
    });
  });

  it('passes grounded factual reply', () => {
    const r = verifyReply({
      userText: 'what is vertiover',
      reply: 'Vertiover is mentioned in the search results as a term.',
      factualTurn: true,
      evidenceTexts: ['Vertiover appears in documentation about software versions.'],
    });
    expect(r.ok).toBe(true);
  });
});
