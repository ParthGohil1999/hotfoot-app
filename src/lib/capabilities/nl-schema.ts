import { BLOCK_LIBRARY } from '@/lib/capabilities/blocks';

/** Block kinds allowed in NL drafts — synced with BLOCK_LIBRARY. */
export const DRAFT_BLOCK_KINDS = [...new Set(BLOCK_LIBRARY.map((b) => b.kind))];

/** Gemini API responseSchema for structured capability drafts. */
export const GEMINI_CAPABILITY_DRAFT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'snake_case capability name' },
    description: { type: 'STRING', description: 'One sentence for the agent to pick this capability' },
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
          kind: { type: 'STRING', enum: DRAFT_BLOCK_KINDS },
          configEntries: {
            type: 'ARRAY',
            description: 'Block config as key-value pairs',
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
} as const;

export type CloudBlockCatalogEntry = { kind: string; blurb: string };

export function blockCatalogForCloud(): CloudBlockCatalogEntry[] {
  return BLOCK_LIBRARY.map((b) => ({ kind: b.kind, blurb: b.blurb }));
}
