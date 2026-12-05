export type VoicePhase = 'idle' | 'listening' | 'processing' | 'speaking';

export type SendOpts = {
  /** Reply should be spoken when agent finishes. */
  voiceTurn?: boolean;
  /** Hide token stream in UI during voice turns. */
  hideTextStream?: boolean;
};
