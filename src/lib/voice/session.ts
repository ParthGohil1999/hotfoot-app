import type { VoicePhase } from '@/lib/voice/types';

export type VoiceSessionCallbacks = {
  onPhase: (phase: VoicePhase, meta?: { transcript?: string }) => void;
  onTranscriptPartial: (text: string) => void;
  /** Load STT and begin capture. */
  onStartListening: () => Promise<void>;
  /** Stop capture and return final transcript. */
  onStopListening: () => Promise<string>;
  /** Run chat pipeline + speak reply; resolves when playback finishes. */
  onProcessUtterance: (transcript: string) => Promise<string | null>;
  /** Speak typed reply during an active session. */
  onSpeak: (text: string) => Promise<void>;
  onCancelSpeech: () => void;
  onError: (message: string) => void;
};

const MIN_UTTERANCE_MS = 600;
const SILENCE_MS = 1500;

/** Framework-agnostic voice session state machine. */
export class VoiceSessionController {
  private phase: VoicePhase = 'idle';
  private active = false;
  private stopSession = false;
  private speechGen = 0;
  private listenStartedAt = 0;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private utteranceLoop: Promise<void> | null = null;

  constructor(private cb: VoiceSessionCallbacks) {}

  getPhase(): VoicePhase {
    return this.phase;
  }

  isActive(): boolean {
    return this.active;
  }

  /** User tapped Voice — enter multi-turn session. */
  async start(): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.stopSession = false;
    await this.enterListening();
  }

  /** Exit voice session entirely. */
  async stop(): Promise<void> {
    this.stopSession = true;
    this.active = false;
    this.clearSilenceTimer();
    this.cb.onCancelSpeech();
    if (this.phase === 'listening') {
      try {
        await this.cb.onStopListening();
      } catch {
        /* ignore */
      }
    }
    this.setPhase('idle');
  }

  /** During TTS — stop speech and resume listening without ending session. */
  async cancelSpeech(): Promise<void> {
    if (this.phase !== 'speaking') return;
    this.speechGen += 1;
    this.cb.onCancelSpeech();
    if (this.active && !this.stopSession) {
      await this.enterListening();
    }
  }

  /** Pause auto-listen (modals, network prompt). */
  pause(): void {
    this.clearSilenceTimer();
  }

  /** Resume auto-listen after pause. */
  async resume(): Promise<void> {
    if (this.active && this.phase === 'idle') {
      await this.enterListening();
    } else if (this.active && this.phase === 'listening') {
      this.scheduleSilenceCheck();
    }
  }

  /** Manual finish utterance from session bar tap. */
  async finishUtterance(): Promise<void> {
    if (this.phase !== 'listening') return;
    await this.endListeningAndProcess();
  }

  notifyTranscriptPartial(text: string): void {
    if (this.phase === 'listening') this.cb.onTranscriptPartial(text);
  }

  /** Signal speech detected — reset silence timer. */
  notifySpeechActivity(): void {
    if (this.phase !== 'listening') return;
    this.scheduleSilenceCheck();
  }

  /** Text typed + Send while session is active — speak reply and resume listening. */
  async deliverExternalReply(text: string): Promise<void> {
    if (!this.active || !text.trim()) return;
    const gen = ++this.speechGen;
    this.clearSilenceTimer();
    this.setPhase('speaking');
    try {
      await this.cb.onSpeak(text);
    } catch (e) {
      this.cb.onError(e instanceof Error ? e.message : String(e));
    }
    if (gen !== this.speechGen || this.stopSession || !this.active) return;
    await this.enterListening();
  }

  private setPhase(phase: VoicePhase, meta?: { transcript?: string }) {
    this.phase = phase;
    this.cb.onPhase(phase, meta);
  }

  private clearSilenceTimer() {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private scheduleSilenceCheck() {
    this.clearSilenceTimer();
    this.silenceTimer = setTimeout(() => {
      void this.onSilenceTimeout();
    }, SILENCE_MS);
  }

  private async onSilenceTimeout() {
    if (this.phase !== 'listening') return;
    const elapsed = Date.now() - this.listenStartedAt;
    if (elapsed < MIN_UTTERANCE_MS) {
      this.scheduleSilenceCheck();
      return;
    }
    await this.endListeningAndProcess();
  }

  private async enterListening(): Promise<void> {
    if (!this.active || this.stopSession) return;
    this.setPhase('listening');
    this.listenStartedAt = Date.now();
    this.cb.onTranscriptPartial('');
    try {
      await this.cb.onStartListening();
      this.scheduleSilenceCheck();
    } catch (e) {
      this.cb.onError(e instanceof Error ? e.message : String(e));
      await this.stop();
    }
  }

  /** Switch UI to speaking before TTS model load completes. */
  beginSpeaking(): void {
    if (!this.active || this.stopSession) return;
    if (this.phase === 'processing') this.setPhase('speaking');
  }

  private async endListeningAndProcess(): Promise<void> {
    if (this.phase !== 'listening') return;
    this.clearSilenceTimer();
    this.setPhase('processing');
    let transcript = '';
    try {
      transcript = (await this.cb.onStopListening()).trim();
    } catch (e) {
      this.cb.onError(e instanceof Error ? e.message : String(e));
      if (this.active && !this.stopSession) await this.enterListening();
      return;
    }
    if (!transcript) {
      this.cb.onTranscriptPartial('');
      if (this.active && !this.stopSession) await this.enterListening();
      return;
    }
    this.setPhase('processing', { transcript });
    try {
      await this.cb.onProcessUtterance(transcript);
    } catch (e) {
      this.cb.onError(e instanceof Error ? e.message : String(e));
      if (this.active && !this.stopSession) await this.enterListening();
      return;
    }
    if (this.stopSession || !this.active) return;
    await this.enterListening();
  }
}
