import { Platform } from 'react-native';

import { createCactusEngine } from './cactus-engine';
import { noopEngine } from './noop-engine';
import type { InferenceEngine } from './types';

export type { ChatMessage, CompleteResult, InferenceEngine, ModelCard, ModelKind } from './types';

let singleton: InferenceEngine | null = null;

export function getInferenceEngine(): InferenceEngine {
  if (!singleton) {
    singleton = Platform.OS === 'web' ? noopEngine : createCactusEngine();
  }
  return singleton;
}
