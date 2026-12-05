/** Block kinds for capability drafts — keep in sync with src/lib/capabilities/nl-schema.ts */
export const DRAFT_BLOCK_KINDS = [
  'web_search',
  'open_url',
  'share',
  'clipboard',
  'notify',
  'location',
  'http',
  'template',
  'scrape',
  'llm',
  'json_pick',
] as const;

export const GEMINI_CAPABILITY_DRAFT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    description: { type: 'STRING' },
    kind: { type: 'STRING', enum: ['recipe', 'flow'] },
    variables: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          description: { type: 'STRING' },
          defaultValue: { type: 'STRING' },
        },
        required: ['name'],
      },
    },
    blocks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          kind: { type: 'STRING', enum: [...DRAFT_BLOCK_KINDS] },
          configEntries: {
            type: 'ARRAY',
            description: 'Block config as key-value pairs, e.g. url, query, instructions, resultVar',
            items: {
              type: 'OBJECT',
              properties: {
                key: { type: 'STRING' },
                value: { type: 'STRING' },
              },
              required: ['key', 'value'],
            },
          },
        },
        required: ['id', 'kind', 'configEntries'],
      },
    },
    examples: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          prompt: { type: 'STRING' },
          call: { type: 'STRING' },
        },
        required: ['prompt'],
      },
    },
  },
  required: ['name', 'description', 'kind', 'variables', 'blocks', 'examples'],
};

export function buildCloudSystemPrompt(): string {
  return `You design mobile automations as JSON for a phone agent.
Use ONLY block kinds from the catalog. Prefer kind "flow" for multi-step tasks (search → reason → act).
Chain steps with \${variable} in configs. Set resultVar when a later block needs prior output.
Use configEntries (key/value pairs) for each block's config — e.g. [{"key":"url","value":"https://..."}].
Use research snippets for current URLs, deep links, and APIs — do not rely on training memory for technical details.
Recipes = 1-3 simple steps without llm. Flows = multi-step with llm reasoning when needed.`;
}

export type DraftRequest = {
  prompt: string;
  research?: {
    queries: string[];
    answer?: string;
    snippets: { title: string; url: string; text: string }[];
  };
  blockCatalog: { kind: string; blurb: string }[];
};

export type DraftResponse = {
  draft: Record<string, unknown>;
  model: string;
  citations?: string[];
};

/** Gemini returns configEntries; normalize to config object for the app parser. */
export function normalizeGeminiDraft(draft: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(draft.blocks)) return draft;
  draft.blocks = draft.blocks.map((raw) => {
    const block = raw as Record<string, unknown>;
    const entries = block.configEntries;
    if (Array.isArray(entries)) {
      const config: Record<string, string> = {};
      for (const row of entries) {
        const e = row as Record<string, unknown>;
        if (typeof e.key === 'string') config[e.key] = String(e.value ?? '');
      }
      const { configEntries: _, ...rest } = block;
      return { ...rest, config };
    }
    if (typeof block.config === 'string') {
      try {
        return { ...block, config: JSON.parse(block.config) as Record<string, string> };
      } catch {
        return { ...block, config: {} };
      }
    }
    return block;
  });
  return draft;
}
