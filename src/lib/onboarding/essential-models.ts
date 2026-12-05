import type { ModelCard } from '@/lib/inference/types';
import { suggestForNeed } from '@/lib/models/capabilities';
import { cardForSlug } from '@/lib/models/prefs';

export type EssentialModelEntry = {
  id: string;
  label: string;
  description: string;
  card: ModelCard;
};

/** Default on-device models offered during first-run onboarding. */
export function essentialOnboardingModels(): EssentialModelEntry[] {
  const tts = cardForSlug('kokoro-heart');
  const embed = cardForSlug('minilm-l6');
  const entries: EssentialModelEntry[] = [
    {
      id: 'embed',
      label: 'Embeddings',
      description: 'Memory search & document RAG',
      card: embed ?? suggestForNeed('llm'),
    },
    {
      id: 'llm',
      label: 'Chat',
      description: 'On-device text conversations',
      card: suggestForNeed('llm'),
    },
    {
      id: 'tools',
      label: 'Tool calling',
      description: 'Skills, HTTP tools & automations',
      card: suggestForNeed('tools'),
    },
    {
      id: 'vlm',
      label: 'Vision',
      description: 'Photos, screenshots & camera',
      card: suggestForNeed('vlm'),
    },
    {
      id: 'stt',
      label: 'Speech-to-text',
      description: 'Voice input & transcription',
      card: suggestForNeed('stt'),
    },
  ];
  if (tts && !tts.unavailableReason) {
    entries.push({
      id: 'tts',
      label: 'Text-to-speech',
      description: 'Spoken replies from Wingman',
      card: tts,
    });
  }
  return entries.filter((e) => !e.card.unavailableReason);
}

export function essentialModelSlugs(): string[] {
  return essentialOnboardingModels().map((e) => e.card.slug);
}
