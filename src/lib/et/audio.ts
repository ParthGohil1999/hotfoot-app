import { File } from 'expo-file-system';

export function pcm16OrWavToFloat32(bytes: Uint8Array): Float32Array {
  let offset = 0;
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    offset = 44;
  }
  const n = Math.floor((bytes.length - offset) / 2);
  const out = new Float32Array(n);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < n; i++) {
    out[i] = view.getInt16(offset + i * 2, true) / 32768;
  }
  return out;
}

export function float32ToPcm16Base64(samples: Float32Array): string {
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const u8 = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return globalThis.btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = globalThis.atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function audioPathToFloat32(uri: string): Promise<Float32Array> {
  const file = new File(uri) as File & { arrayBuffer?: () => Promise<ArrayBuffer>; bytesSync?: () => Uint8Array };
  const buf = file.arrayBuffer ? await file.arrayBuffer() : file.bytesSync!();
  return pcm16OrWavToFloat32(buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf);
}
