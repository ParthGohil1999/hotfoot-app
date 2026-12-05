import {
  AudioQuality,
  IOSOutputFormat,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  RecordingPresets,
} from 'expo-audio';
import type { RecordingOptions } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { getInferenceEngine } from '@/lib/inference';
import { ensureLocalModelsLoaded } from '@/lib/models/load';

/** Whisper wants 16 kHz mono 16-bit PCM WAV. */
export const ET_STT_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.wav',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 256000,
  android: {
    outputFormat: 'default',
    audioEncoder: 'default',
  },
  ios: {
    outputFormat: IOSOutputFormat.LINEARPCM,
    audioQuality: AudioQuality.MAX,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};

export async function ensureMic(): Promise<boolean> {
  const { granted } = await requestRecordingPermissionsAsync();
  if (granted) {
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
  }
  return granted;
}

export { RecordingPresets, useAudioRecorder };

function pcmBase64ToWavBytes(pcmBase64: string, sampleRate: number): Uint8Array {
  const binary = globalThis.atob(pcmBase64);
  const pcm = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) pcm[i] = binary.charCodeAt(i);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const dataSize = pcm.length;
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  const wav = new Uint8Array(44 + dataSize);
  wav.set(new Uint8Array(header), 0);
  wav.set(pcm, 44);
  return wav;
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export async function transcribeFile(uri: string) {
  await ensureLocalModelsLoaded({ kinds: ['stt'] });
  const engine = getInferenceEngine();
  return engine.transcribe({ audioPath: uri });
}

export async function speakWithKokoro(text: string): Promise<string | null> {
  await ensureLocalModelsLoaded({ kinds: ['tts'] });
  const engine = getInferenceEngine();
  const spoken = await engine.speak(text);
  if (!spoken.success || !spoken.pcmBase64) return spoken.error ?? 'Kokoro TTS failed';
  const file = new File(Paths.cache, `tts-${Date.now()}.wav`);
  file.write(pcmBase64ToWavBytes(spoken.pcmBase64, spoken.sampleRate || 24000));
  const player = createAudioPlayer(file.uri);
  player.play();
  return file.uri;
}
