import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { getInferenceEngine } from '@/lib/inference';
import { ensureVoiceModels } from '@/lib/models/load';
import { splitForSpeech } from '@/lib/voice/speech-chunks';
import { textForSpeech } from '@/lib/voice/speech-text';

let activePlayer: ReturnType<typeof createAudioPlayer> | null = null;
let playGen = 0;

function pcmBase64ToWavBytes(pcmBase64: string, sampleRate: number): Uint8Array {
  const binary = globalThis.atob(pcmBase64);
  const pcm = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) pcm[i] = binary.charCodeAt(i);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const dataSize = pcm.length;
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  const wav = new Uint8Array(44 + dataSize);
  wav.set(new Uint8Array(header), 0);
  wav.set(pcm, 44);
  return wav;
}

export { textForSpeech } from '@/lib/voice/speech-text';

export function cancelSpeech(): void {
  playGen += 1;
  if (activePlayer) {
    try {
      activePlayer.pause();
      activePlayer.remove();
    } catch {
      /* ignore */
    }
    activePlayer = null;
  }
}

export async function prepareTts(): Promise<boolean> {
  await ensureVoiceModels(['tts']);
  return getInferenceEngine().isLoaded('tts');
}

export async function speak(text: string): Promise<void> {
  const gen = ++playGen;
  cancelSpeech();
  playGen = gen;
  const spoken = text.trim();
  if (!spoken) return;

  await ensureVoiceModels(['tts']);
  const engine = getInferenceEngine();
  if (!engine.isLoaded('tts')) {
    throw new Error('No TTS voice loaded. Get a Kokoro voice in Models.');
  }

  await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  const result = await engine.speak(spoken);
  if (gen !== playGen) return;
  if (!result.success || !result.pcmBase64) {
    throw new Error(result.error ?? 'Kokoro TTS failed');
  }

  const file = new File(Paths.cache, `tts-${Date.now()}.wav`);
  file.write(pcmBase64ToWavBytes(result.pcmBase64, result.sampleRate || 24000));
  const player = createAudioPlayer(file.uri);
  activePlayer = player;
  player.play();

  await new Promise<void>((resolve) => {
    const started = Date.now();
    const poll = setInterval(() => {
      if (gen !== playGen) {
        clearInterval(poll);
        resolve();
        return;
      }
      const playing = player.playing;
      const t = player.currentTime ?? 0;
      const dur = player.duration ?? 0;
      const done = !playing && t > 0;
      const timedOut = Date.now() - started > Math.max(120_000, dur * 1000 + 5000);
      if (done || timedOut || (dur > 0 && t >= dur - 0.05)) {
        clearInterval(poll);
        if (gen === playGen) {
          try {
            player.pause();
            player.remove();
          } catch {
            /* ignore */
          }
          activePlayer = null;
        }
        resolve();
      }
    }, 120);
  });
}

/** Play reply aloud sentence-by-sentence so the first words land sooner. */
export async function speakSentences(text: string): Promise<void> {
  const spoken = textForSpeech(text);
  const parts = splitForSpeech(spoken);
  for (const part of parts) {
    await speak(part);
  }
}
