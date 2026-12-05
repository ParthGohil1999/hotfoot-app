import { File } from 'expo-file-system';

import type { TurnFile } from '@/lib/intent/detect';
import { getInferenceEngine } from '@/lib/inference';
import type { ModelKind } from '@/lib/inference/types';
import { ChatModelNeedError } from '@/lib/models/load';
import { listInstalled } from '@/lib/models/registry';
import type { ChatRoute } from '@/lib/models/route';
import { runEtVisionTool } from '@/lib/et/vision';

export async function runTurnPrepass(
  route: ChatRoute,
  opts: { files?: TurnFile[]; audio?: string[]; images?: string[] },
): Promise<{ textPrefix: string; images?: string[] }> {
  if (route.prepass === 'stt') {
    const engine = getInferenceEngine();
    const rows = await listInstalled();
    const stt = rows.find((r) => r.kind === 'stt');
    if (!stt) throw new ChatModelNeedError('stt');
    if (engine.loadedSlug('stt') !== stt.slug) {
      await engine.init('stt' as ModelKind, stt.path);
    }
    const path = opts.audio?.[0] ?? opts.files?.find((f) => /audio|\.m4a|\.wav|\.mp3/i.test(`${f.mime} ${f.uri} ${f.name}`))?.uri;
    if (!path) return { textPrefix: '', images: opts.images };
    const { success, response, error } = await engine.transcribe({ audioPath: path });
    try {
      if (engine.isLoaded('stt')) await engine.destroy('stt');
    } catch {
      /* ignore */
    }
    if (!success || !response.trim()) {
      throw new Error(error ?? 'Could not transcribe that audio.');
    }
    return { textPrefix: `Transcribed audio:\n${response.trim()}\n\n`, images: opts.images };
  }

  if (route.prepass === 'docs') {
    const files = opts.files ?? [];
    const chunks: string[] = [];
    for (const f of files.slice(0, 3)) {
      const text = await readPlainFile(f.uri, f.name);
      if (text) chunks.push(`File ${f.name ?? 'attachment'}:\n${text}`);
    }
    if (!chunks.length) return { textPrefix: '', images: opts.images };
    return { textPrefix: `${chunks.join('\n---\n')}\n\n`, images: opts.images };
  }

  if (route.prepass === 'ocr') {
    const image = opts.images?.[0];
    if (!image) return { textPrefix: '', images: opts.images };
    const ran = await runEtVisionTool('ocr_image', { image });
    if (!ran.ok) throw new ChatModelNeedError('ocr');
    return {
      textPrefix: `OCR text from the image:\n${ran.output}\n\n`,
      images: undefined,
    };
  }

  return { textPrefix: '', images: opts.images };
}

async function readPlainFile(uri: string, name?: string): Promise<string> {
  const label = (name ?? uri).toLowerCase();
  if (/\.pdf(\?|$)/i.test(label)) {
    return `[PDF attached: ${name ?? 'file.pdf'} — on-device PDF text extract is not available. Ask the user to paste text or attach a .txt.]`;
  }
  try {
    const file = new File(uri);
    const text = await file.text();
    return text.slice(0, 12000);
  } catch {
    return '';
  }
}
