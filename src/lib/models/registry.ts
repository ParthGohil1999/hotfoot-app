import * as Device from 'expo-device';
import { Directory, File, Paths } from 'expo-file-system';

import type { ModelCard, ModelKind } from '@/lib/inference/types';
import { getDb } from '@/lib/storage/db';

/** Starter CQ bundles — slugs match Cactus-Compute HF style, not GGUF pickers. */
export const STARTER_MODELS: ModelCard[] = [
  {
    slug: 'qwen3-0.6b-cq4',
    name: 'Qwen3 0.6B CQ4',
    kind: 'llm',
    sizeMb: 450,
    minRamGb: 4,
    hfId: 'Qwen/Qwen3-0.6B',
    bits: '4',
  },
  {
    slug: 'parakeet-tdt-0.6b-cq4',
    name: 'Parakeet TDT 0.6B CQ4 (STT)',
    kind: 'stt',
    sizeMb: 400,
    minRamGb: 4,
    hfId: 'nvidia/parakeet-tdt-0.6b-v3',
    bits: '4',
  },
  {
    slug: 'kokoro-cq4',
    name: 'Kokoro CQ4 (Cactus TTS)',
    kind: 'tts',
    sizeMb: 120,
    minRamGb: 3,
    bits: '4',
  },
  {
    slug: 'lfm2-vl-450m-cq4',
    name: 'LFM2-VL 450M CQ4',
    kind: 'vlm',
    sizeMb: 380,
    minRamGb: 4,
    bits: '4',
  },
];

export function ramTierGb(): number {
  const total = Device.totalMemory;
  if (!total) return 6;
  return Math.round(total / (1024 * 1024 * 1024));
}

export function warnIfTooBig(model: ModelCard): string | null {
  const ram = ramTierGb();
  if (ram < model.minRamGb) {
    return `This phone has about ${ram} GB RAM. ${model.name} wants ${model.minRamGb} GB+. Download may fail to load.`;
  }
  return null;
}

export function modelsDir(): Directory {
  return new Directory(Paths.document, 'cactus-models');
}

export function modelPath(slug: string): string {
  return new Directory(modelsDir(), slug).uri;
}

export async function listInstalled(): Promise<{ slug: string; kind: string; path: string }[]> {
  const db = await getDb();
  return db.getAllAsync('SELECT slug, kind, path FROM installed_models');
}

export async function markInstalled(model: ModelCard, path: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO installed_models (slug, kind, path, size_mb, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET path = excluded.path',
    model.slug,
    model.kind,
    path,
    model.sizeMb,
    Date.now(),
  );
}

export async function removeInstalled(slug: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM installed_models WHERE slug = ?', slug);
  try {
    new Directory(modelsDir(), slug).delete();
  } catch {
    /* missing folder is fine */
  }
}

/** Placeholder download: creates a marker file. Real CQ weights come from cactus download / HF after native cactus CLI is available on-device. */
export async function downloadModel(
  model: ModelCard,
  onProgress: (p: number) => void,
): Promise<string> {
  const dir = new Directory(modelsDir(), model.slug);
  if (!dir.exists) dir.create();
  const marker = new File(dir, 'bundle.json');
  for (const p of [0.2, 0.5, 0.8, 1]) {
    onProgress(p);
    await new Promise((r) => setTimeout(r, 200));
  }
  marker.write(JSON.stringify({ slug: model.slug, hfId: model.hfId, bits: model.bits, note: 'Replace with cactus download output' }));
  const path = dir.uri;
  await markInstalled(model, path);
  return path;
}

export function kindFromSlug(slug: string): ModelKind {
  return STARTER_MODELS.find((m) => m.slug === slug)?.kind ?? 'llm';
}
