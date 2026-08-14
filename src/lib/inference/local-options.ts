/** Cloud fallback stays off unless the user flips an explicit setting. */
export function localCompleteOptions(options?: {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
  stopSequences?: string[];
  cloudHandoff?: boolean;
  confidenceThreshold?: number;
  enableThinking?: boolean;
}): string {
  return JSON.stringify({
    temperature: options?.temperature ?? 0.7,
    top_p: options?.topP,
    top_k: options?.topK,
    max_tokens: options?.maxTokens ?? 512,
    stop_sequences: options?.stopSequences,
    enable_thinking: options?.enableThinking,
    // Enforce on-device unless the user opted in.
    cloud_handoff: options?.cloudHandoff === true,
    confidence_threshold: options?.cloudHandoff ? (options.confidenceThreshold ?? 0.7) : 0,
  });
}
