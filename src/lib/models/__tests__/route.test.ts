import { describe, expect, it } from 'vitest';

import { detectTurnIntent, looksLikeMemoryAsk } from '@/lib/intent/detect';
import { detectSocialKind } from '@/lib/inference/templates';
import { isTinyChat, smallestBySize } from '@/lib/models/capabilities';

describe('turn routing policy', () => {
  it('classifies social greetings', () => {
    expect(detectTurnIntent({ text: 'Hiii' }).intent).toBe('social');
    expect(detectSocialKind('Hiii')).toBe('greeting');
  });

  it('classifies casual check-ins as social, not factual', () => {
    expect(detectTurnIntent({ text: "What's going on?" }).intent).toBe('social');
    expect(detectSocialKind("What's going on?")).toBe('checkin');
    expect(detectTurnIntent({ text: 'how are you?' }).intent).toBe('social');
  });

  it('classifies memory asks', () => {
    expect(detectTurnIntent({ text: 'what did I say about the project?' }).intent).toBe('memory');
    expect(looksLikeMemoryAsk('remember when we talked about shipping')).toBe(true);
  });

  it('Auto everyday chat skips tiny when a capable LLM is installed', () => {
    const llms = [
      { slug: 'qwen3-0-6b-q' },
      { slug: 'qwen3-1-7b-q' },
    ];
    const decent = llms.filter((r) => !isTinyChat(r.slug));
    const chatty = decent.filter((r) => !/hammer/i.test(r.slug));
    const chosen = smallestBySize(chatty) ?? smallestBySize(decent);
    expect(chosen?.slug).toBe('qwen3-1-7b-q');
  });

  it('routes factual questions', () => {
    expect(detectTurnIntent({ text: 'what is vertiover 16?' }).intent).toBe('factual');
  });
});
