import type { InferenceEngine } from './types';

export const noopEngine: InferenceEngine = {
  isNativeAvailable: false,
  async init() {},
  async destroy() {},
  async complete({ messages }) {
    const last = messages.filter((m) => m.role === 'user').at(-1)?.content ?? '';
    return {
      success: false,
      response: '',
      error:
        'Cactus v2 native module is not linked. Open the Expo development build (not Expo Go), run `cactus build --apple/--android`, then rebuild.',
    };
  },
  async transcribe() {
    return { success: false, response: '', error: 'Cactus STT needs a development build.' };
  },
  async streamTranscribeStart() {},
  async streamTranscribeProcess() {
    return { confirmed: '', pending: '' };
  },
  async streamTranscribeStop() {
    return { confirmed: '' };
  },
  async speak() {
    return {
      success: false,
      pcmBase64: '',
      sampleRate: 24000,
      error: 'Cactus TTS needs a development build. OS voices are not used.',
    };
  },
  async embed() {
    return [];
  },
  async imageEmbed() {
    return [];
  },
  async ragQuery() {
    return { chunks: [] };
  },
};
