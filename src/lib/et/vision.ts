import { Platform } from 'react-native';

import type { ModelKind } from '@/lib/inference/types';
import { STARTER_MODELS, resolveEtConfig } from '@/lib/models/et-catalog';
import { listInstalled } from '@/lib/models/registry';

const TOOL_KIND: Record<string, ModelKind> = {
  classify_image: 'classify',
  detect_objects: 'detect',
  segment_instances: 'instanceSeg',
  segment_semantics: 'semanticSeg',
  estimate_pose: 'pose',
  style_transfer: 'style',
  ocr_image: 'ocr',
  ocr_vertical: 'verticalOcr',
  generate_image: 't2i',
  embed_image: 'imageEmbed',
  redact_pii: 'privacy',
};

function imageArg(input: Record<string, unknown>): string {
  return String(input.image ?? input.input ?? input.path ?? '');
}

async function installedCard(kind: ModelKind) {
  const rows = await listInstalled();
  const row = rows.find((r) => r.kind === kind);
  if (!row) return null;
  return STARTER_MODELS.find((m) => m.slug === row.slug) ?? null;
}

function slim(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, 24).map(slim);
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (Array.isArray(o.mask) && o.mask.length > 32) {
      return { ...o, mask: `[${o.mask.length} cells]` };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) out[k] = slim(v);
    return out;
  }
  return value;
}

export async function runEtVisionTool(
  name: string,
  input: Record<string, unknown>,
): Promise<{ ok: boolean; output: string }> {
  if (Platform.OS === 'web') {
    return { ok: false, output: 'Vision tools run on iOS/Android development builds.' };
  }
  const kind = TOOL_KIND[name];
  if (!kind) return { ok: false, output: `Unknown ExecuTorch tool ${name}` };
  const card = await installedCard(kind);
  if (!card) {
    return { ok: false, output: `No ${kind} model installed. Get one in Models, then try again.` };
  }
  const et = require('react-native-executorch') as typeof import('react-native-executorch');
  const lang = String(input.language ?? 'en');
  const cfg = resolveEtConfig(card, { language: lang }) as never;
  if (!cfg) return { ok: false, output: `Could not resolve ${card.slug}` };

  const image = imageArg(input);
  let mod: { delete: () => void } | null = null;
  try {
    if (kind === 'classify') {
      const m = await et.ClassificationModule.fromModelName(cfg);
      mod = m;
      const scores = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(scores)) };
    }
    if (kind === 'detect') {
      const m = await et.ObjectDetectionModule.fromModelName(cfg);
      mod = m;
      const hits = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(hits)) };
    }
    if (kind === 'instanceSeg') {
      const m = await et.InstanceSegmentationModule.fromModelName(cfg);
      mod = m;
      const instances = await m.forward(image);
      let picked: unknown = instances;
      if (input.x != null && input.y != null) {
        picked = et.selectByPoint(instances, Number(input.x), Number(input.y));
      } else if (input.box) {
        const box = typeof input.box === 'string' ? JSON.parse(input.box) : input.box;
        picked = et.selectByBox(instances, box);
      } else if (input.text) {
        picked = {
          note: 'selectByText needs CLIP embeddings; returning all instances. Pass x/y or box to filter.',
          instances: slim(instances),
        };
      }
      return { ok: true, output: JSON.stringify(slim(picked)) };
    }
    if (kind === 'semanticSeg') {
      const m = await et.SemanticSegmentationModule.fromModelName(cfg);
      mod = m;
      const mask = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(mask)) };
    }
    if (kind === 'pose') {
      const m = await et.PoseEstimationModule.fromModelName(cfg);
      mod = m;
      const pose = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(pose)) };
    }
    if (kind === 'style') {
      const m = await et.StyleTransferModule.fromModelName(cfg);
      mod = m;
      const out = await m.forward(image);
      const uri = typeof out === 'string' ? out : null;
      return { ok: true, output: JSON.stringify({ preview: uri, result: slim(out) }) };
    }
    if (kind === 'ocr') {
      const m = await et.OCRModule.fromModelName(cfg);
      mod = m;
      const text = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(text)) };
    }
    if (kind === 'verticalOcr') {
      const m = await et.VerticalOCRModule.fromModelName({ ...(cfg as object), independentCharacters: true } as never);
      mod = m;
      const text = await m.forward(image);
      return { ok: true, output: JSON.stringify(slim(text)) };
    }
    if (kind === 't2i') {
      const m = await et.TextToImageModule.fromModelName(cfg);
      mod = m;
      const prompt = String(input.input ?? input.prompt ?? '');
      const size = card.slug.includes('256') ? 256 : 512;
      const uri = await m.forward(prompt, size);
      return { ok: true, output: JSON.stringify({ preview: uri }) };
    }
    if (kind === 'imageEmbed') {
      const m = await et.ImageEmbeddingsModule.fromModelName(cfg);
      mod = m;
      const vec = await m.forward(image);
      return { ok: true, output: JSON.stringify({ dim: (vec as Float32Array).length, preview: Array.from(vec as Float32Array).slice(0, 8) }) };
    }
    if (kind === 'privacy') {
      const m = await et.PrivacyFilterModule.fromModelName(cfg);
      mod = m;
      const entities = await m.generate(String(input.input ?? input.text ?? ''));
      return { ok: true, output: JSON.stringify(slim(entities)) };
    }
    return { ok: false, output: `Unhandled kind ${kind}` };
  } catch (e) {
    return { ok: false, output: e instanceof Error ? e.message : String(e) };
  } finally {
    try {
      mod?.delete();
    } catch {
      /* ignore */
    }
  }
}
