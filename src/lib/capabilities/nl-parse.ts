import { kindFromBlockCount } from '@/lib/capabilities/adapters';
import { BLOCK_LIBRARY, defaultBlockConfig } from '@/lib/capabilities/blocks';
import type { BlockKind, CapabilityBlock, CapabilityDefinition } from '@/lib/capabilities/schema';
import { snakeFlowName } from '@/lib/flows/schema';
import { snakeName } from '@/lib/tools/types';

const ALLOWED_KINDS = new Set<BlockKind>(BLOCK_LIBRARY.map((b) => b.kind));

function inferKind(blocks: CapabilityBlock[], declared?: CapabilityDefinition['kind']): CapabilityDefinition['kind'] {
  if (declared === 'flow' || declared === 'recipe') return declared;
  if (blocks.some((b) => b.kind === 'llm' || b.kind === 'scrape')) return 'flow';
  if (blocks.length >= 3) return 'flow';
  return kindFromBlockCount(blocks.length);
}

function normalizeBlock(raw: Partial<CapabilityBlock>, index: number): CapabilityBlock | null {
  const kind = raw.kind as BlockKind | undefined;
  if (!kind || !ALLOWED_KINDS.has(kind)) return null;
  const defaults = defaultBlockConfig(kind);
  const config: Record<string, string> = { ...defaults };
  const rawConfig = raw.config;
  if (rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig)) {
    for (const [k, v] of Object.entries(rawConfig)) {
      if (v != null) config[k] = String(v);
    }
  }
  const entries = (raw as { configEntries?: { key?: string; value?: unknown }[] }).configEntries;
  if (Array.isArray(entries)) {
    for (const e of entries) {
      if (e.key) config[e.key] = String(e.value ?? '');
    }
  }
  return { id: raw.id ?? `b-${index + 1}`, kind, config, if: raw.if };
}

export function parseCapabilityDraft(raw: string, sourcePrompt: string): CapabilityDefinition | null {
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Partial<CapabilityDefinition>;
    if (!o.description?.trim() || !Array.isArray(o.blocks) || !o.blocks.length) return null;

    const blocks = o.blocks
      .slice(0, 16)
      .map((b, i) => normalizeBlock(b as Partial<CapabilityBlock>, i))
      .filter((b): b is CapabilityBlock => b != null);
    if (!blocks.length) return null;

    const kind = inferKind(blocks, o.kind);
    const nameRaw = o.name?.trim() || o.description.trim();
    const variables =
      o.variables?.length && o.variables.every((v) => v.name?.trim())
        ? o.variables.map((v) => ({
            name: v.name.trim(),
            description: v.description ?? '',
            defaultValue: v.defaultValue ?? '',
          }))
        : [{ name: 'input', description: 'What the user asked for', defaultValue: '' }];

    return {
      id: kind === 'flow' ? `flow-${Date.now()}` : `tool-${Date.now()}`,
      name: kind === 'flow' ? snakeFlowName(nameRaw) : snakeName(nameRaw),
      description: o.description.trim().slice(0, 500),
      enabled: true,
      kind,
      variables,
      blocks,
      examples:
        o.examples?.length && o.examples.some((e) => e.prompt?.trim())
          ? o.examples.map((e) => ({ prompt: e.prompt.trim().slice(0, 200), call: e.call ?? '{}' }))
          : [{ prompt: sourcePrompt.trim().slice(0, 200), call: '{}' }],
      updatedAt: Date.now(),
      cloudId: null,
      needsNetwork: blocks.some((b) => ['http', 'web_search', 'scrape', 'llm'].includes(b.kind)),
    };
  } catch {
    return null;
  }
}
