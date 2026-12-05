import { Directory, File, Paths } from 'expo-file-system';

/** ExecuTorch Message.mediaPath is one path per message; generate() can take several such messages. */
export const VLM_MAX_IMAGES = 4;

function asFileUri(uri: string): string {
  if (uri.startsWith('file://')) return uri;
  if (uri.startsWith('/')) return `file://${uri}`;
  return uri;
}

function looksLikeJpegOrPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  return jpeg || png;
}

/** Copy a picker/camera URI to a JPEG/PNG file:// path OpenCV can imread. */
export async function prepareEtImage(uri: string): Promise<string> {
  const dir = new Directory(Paths.cache, 'et-images');
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    /* exists */
  }
  const dest = new File(Paths.cache, 'et-images', `et-${Date.now()}.jpg`);
  const src = new File(uri);
  if (!src.exists) {
    throw new Error('Could not read that photo. Try another one from the library.');
  }
  const bytes = src.bytesSync();
  if (!looksLikeJpegOrPng(bytes)) {
    throw new Error('That photo is not a JPEG/PNG the vision model can read. Pick again.');
  }
  if (dest.exists) dest.delete();
  dest.create();
  dest.write(bytes);
  if (!dest.exists) throw new Error('Could not save that photo. Try another one.');
  return asFileUri(dest.uri);
}
