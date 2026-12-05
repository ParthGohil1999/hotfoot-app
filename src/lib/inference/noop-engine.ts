import type { InferenceEngine } from './types';

export const noopEngine: InferenceEngine = {
  isNativeAvailable: false,
  isLoaded() {
    return false;
  },
  loadedSlug() {
    return null;
  },
  lastInitError: null,
  async init() {},
  async destroy() {},
  async complete() {
    return {
      success: false,
      response: '',
      error: 'On-device ExecuTorch is not linked. Open the Expo development build (not Expo Go) and rebuild after installing react-native-executorch.',
    };
  },
  async transcribe() {
    return { success: false, response: '', error: 'Speech-to-text needs a development build.' };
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
      error: 'Text-to-speech needs a development build.',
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
