import type { Embeddings } from 'react-native-rag';

import { getInferenceEngine } from '@/lib/inference';
import { ensureLocalModelsLoaded } from '@/lib/models/load';

/**
 * MiniLM via the app's existing ExecuTorch engine — not a second TextEmbeddingsModule.
 */
export class WingmanEmbeddings implements Embeddings {
  async load() {
    await ensureLocalModelsLoaded({ kinds: ['embed'] });
    return this;
  }

  async unload() {
    /* keep MiniLM next to the chat model */
  }

  async embed(text: string): Promise<number[]> {
    await this.load();
    const vec = await getInferenceEngine().embed(text);
    return vec;
  }
}
