export type ChatRole = 'system' | 'user' | 'assistant';

export type ChatMessage = {
  role: ChatRole;
  content: string;
  images?: string[];
};

export type ToolDefinition = {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
};

export type CompleteOptions = {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
  stopSequences?: string[];
  /** Product default: local only. Never silent cloud handoff. */
  cloudHandoff?: boolean;
  confidenceThreshold?: number;
  enableThinking?: boolean;
};

export type CompleteResult = {
  success: boolean;
  response: string;
  thinking?: string;
  functionCalls?: { name: string; arguments: Record<string, unknown> }[];
  cloudHandoff?: boolean;
  timeToFirstTokenMs?: number;
  totalTimeMs?: number;
  decodeTps?: number;
  error?: string | null;
};

export type TranscribeResult = {
  success: boolean;
  response: string;
  error?: string | null;
};

export type SpeakResult = {
  success: boolean;
  pcmBase64: string;
  sampleRate: number;
  error?: string | null;
};

export type ModelKind = 'llm' | 'stt' | 'tts' | 'vlm' | 'embed';

export type ModelCard = {
  slug: string;
  name: string;
  kind: ModelKind;
  sizeMb: number;
  minRamGb: number;
  hfId?: string;
  bits?: string;
};

export type InferenceEngine = {
  isNativeAvailable: boolean;
  init(kind: ModelKind, modelPath: string): Promise<void>;
  destroy(kind?: ModelKind): Promise<void>;
  complete(params: {
    messages: ChatMessage[];
    options?: CompleteOptions;
    tools?: ToolDefinition[];
    onToken?: (token: string) => void;
    imagePaths?: string[];
  }): Promise<CompleteResult>;
  transcribe(params: { pcmBase64?: string; audioPath?: string }): Promise<TranscribeResult>;
  streamTranscribeStart(): Promise<void>;
  streamTranscribeProcess(pcmBase64: string): Promise<{ confirmed: string; pending: string }>;
  streamTranscribeStop(): Promise<{ confirmed: string }>;
  speak(text: string): Promise<SpeakResult>;
  embed(text: string): Promise<number[]>;
  imageEmbed(imagePath: string): Promise<number[]>;
  ragQuery(query: string, topK?: number): Promise<{ chunks: { content: string; score: number; source?: string }[] }>;
};
