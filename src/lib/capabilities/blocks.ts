import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FLOW_BLOCK_META } from '@/lib/flows/schema';
import { SIMPLE_JOBS } from '@/lib/tools/jobs';
import type { BlockKind } from '@/lib/capabilities/schema';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type BlockMeta = {
  kind: BlockKind;
  title: string;
  blurb: string;
  icon?: IconName;
  recipe?: boolean;
  flow?: boolean;
};

const TOOL_BLOCKS: BlockMeta[] = SIMPLE_JOBS.map((j) => ({
  kind: j.action,
  title: j.title,
  blurb: j.blurb,
  icon: j.icon,
  recipe: true,
  flow: j.action !== 'notify',
}));

const EXTRA_BLOCKS: BlockMeta[] = [
  { kind: 'scrape', title: 'Web scrape', blurb: 'Fetch page and extract plain text', recipe: false, flow: true },
  { kind: 'llm', title: 'LLM instruction', blurb: 'Run a prompt on the chat model', recipe: false, flow: true },
  {
    kind: 'json_pick',
    title: 'Pick JSON fields',
    blurb: 'Turn API JSON into rows with dot paths',
    recipe: true,
    flow: true,
  },
];

export const BLOCK_LIBRARY: BlockMeta[] = [
  ...TOOL_BLOCKS,
  ...FLOW_BLOCK_META.filter((f) => !TOOL_BLOCKS.some((t) => t.kind === f.kind)).map((f) => ({
    kind: f.kind,
    title: f.title,
    blurb: f.blurb,
    recipe: f.kind !== 'llm' && f.kind !== 'scrape',
    flow: true,
  })),
  ...EXTRA_BLOCKS,
];

export function blocksForKind(kind: 'recipe' | 'flow'): BlockMeta[] {
  return BLOCK_LIBRARY.filter((b) => (kind === 'recipe' ? b.recipe : b.flow));
}

export function defaultBlockConfig(kind: BlockKind): Record<string, string> {
  if (kind === 'http') return { url: 'https://', method: 'GET' };
  if (kind === 'web_search') return { query: '${input}' };
  if (kind === 'open_url') return { url: 'https://' };
  if (kind === 'share' || kind === 'clipboard' || kind === 'template') return { text: '${input}' };
  if (kind === 'notify') return { title: 'Wingman', text: '${input}' };
  if (kind === 'location') return { title: 'You' };
  if (kind === 'scrape') return { url: 'https://', resultVar: 'page' };
  if (kind === 'llm') return { instructions: 'Summarize: ${input}', resultVar: '' };
  if (kind === 'json_pick') return { sourceVar: 'body', path: 'items', resultVar: 'rows' };
  return {};
}
