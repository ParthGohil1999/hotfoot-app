import type { AudioRecorder } from 'expo-audio';

import { getInferenceEngine } from '@/lib/inference';
import { ensureMic } from '@/lib/voice/et-audio';
import { ensureSttForVoice, unloadVoiceModels } from '@/lib/models/load';

const METER_POLL_MS = 250;
const SPEECH_DB = -42;

export type SttCaptureCallbacks = {
  onPartial: (text: string) => void;
  onSpeechActivity: () => void;
};

/** Records one utterance; uses metering for end-of-speech when available. */
export class VoiceSttCapture {
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private capturing = false;
  private useStream = false;

  constructor(
    private recorder: AudioRecorder,
    private cb: SttCaptureCallbacks,
  ) {}

  async start(): Promise<void> {
    if (this.capturing) return;
    const ok = await ensureMic();
    if (!ok) throw new Error('Microphone permission required.');
    await ensureSttForVoice();
    const engine = getInferenceEngine();
    this.useStream = true;
    try {
      await engine.streamTranscribeStart();
    } catch {
      this.useStream = false;
    }
    await this.recorder.prepareToRecordAsync();
    this.recorder.record();
    this.capturing = true;
    this.pollTimer = setInterval(() => this.tick(), METER_POLL_MS);
  }

  async stop(): Promise<string> {
    this.capturing = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    try {
      await this.recorder.stop();
    } catch {
      /* may already be stopped */
    }
    const uri = this.recorder.uri;
    const engine = getInferenceEngine();
    if (this.useStream) {
      try {
        const { confirmed } = await engine.streamTranscribeStop();
        if (confirmed.trim()) {
          await unloadVoiceModels(['stt']);
          return confirmed.trim();
        }
      } catch {
        /* fall through to batch */
      }
    }
    if (!uri) {
      await unloadVoiceModels(['stt']);
      return '';
    }
    const batch = await engine.transcribe({ audioPath: uri });
    await unloadVoiceModels(['stt']);
    return batch.success ? batch.response.trim() : '';
  }

  async cancel(): Promise<void> {
    this.capturing = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    try {
      await this.recorder.stop();
    } catch {
      /* ignore */
    }
    const engine = getInferenceEngine();
    if (this.useStream) {
      try {
        await engine.streamTranscribeStop();
      } catch {
        /* ignore */
      }
    }
    await unloadVoiceModels(['stt']);
  }

  private tick() {
    if (!this.capturing) return;
    try {
      const status = this.recorder.getStatus?.();
      if (status?.metering != null && status.metering > SPEECH_DB) {
        this.cb.onSpeechActivity();
      }
    } catch {
      /* metering optional */
    }
  }
}
