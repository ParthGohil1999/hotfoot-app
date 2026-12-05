import {
  createDownloadResumable,
  FileSystemSessionType,
  moveAsync,
  type DownloadProgressData,
} from 'expo-file-system/legacy';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export type ByteProgressEvent = {
  downloadedBytes: number;
  totalBytes: number;
  note?: string;
};

export class DownloadCancelledError extends Error {
  constructor() {
    super('Download cancelled');
    this.name = 'DownloadCancelledError';
  }
}

type ResourceSource = string | number | object;
type Resumable = ReturnType<typeof createDownloadResumable>;

let byteSink: ((e: ByteProgressEvent) => void) | null = null;
let abortRequested = false;
let abortWaiter: ((err?: unknown) => void) | null = null;
let activeSources: ResourceSource[] = [];
const activeResumables = new Map<string, Resumable>();

function expoFetcher() {
  return require('react-native-executorch-expo-resource-fetcher') as typeof import('react-native-executorch-expo-resource-fetcher');
}

/** Models UI listens here for real GET bytes (not HEAD guesses). */
export function onFetchBytes(cb: ((e: ByteProgressEvent) => void) | null) {
  byteSink = cb;
}

export function abortActiveFetch(): void {
  abortRequested = true;
  const wake = abortWaiter;
  abortWaiter = null;
  wake?.(new DownloadCancelledError());
  for (const resumable of activeResumables.values()) {
    void resumable.cancelAsync().catch(() => {});
  }
  activeResumables.clear();
  const sources = activeSources;
  if (!sources.length) return;
  try {
    void expoFetcher().ExpoResourceFetcher.cancelFetching(...sources).catch(() => {});
  } catch {
    /* none active yet (HEAD phase) */
  }
}

export function cancelHungTasks(): void {
  abortActiveFetch();
}

function etDir(): Directory {
  const dir = new Directory(Paths.document, 'react-native-executorch');
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    /* exists */
  }
  return dir;
}

function barePath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice(7) : uri;
}

function fileSize(file: File): number {
  try {
    return file.exists ? file.size : 0;
  } catch {
    return 0;
  }
}

/** Match react-native-executorch ResourceFetcherUtils.getFilenameFromUri */
function filenameFromUri(uri: string): string {
  let cleanUri = uri.replace(/^https?:\/\//, '');
  cleanUri = cleanUri.split('#')[0] ?? cleanUri;
  return cleanUri.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function localPathForSource(source: string): File {
  return new File(etDir(), filenameFromUri(source));
}

function isInterrupt(e: unknown): boolean {
  if (e instanceof DownloadCancelledError) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /interrupt|cancel/i.test(msg);
}

async function headContentLength(url: string): Promise<number> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    if (!response.ok) return 0;
    const cl = response.headers.get('content-length');
    return cl ? parseInt(cl, 10) : 0;
  } catch {
    return 0;
  }
}

function emitBytes(downloadedBytes: number, totalBytes: number, note = 'Downloading') {
  byteSink?.({ downloadedBytes, totalBytes, note });
}

async function downloadHttp(
  url: string,
  onPart: (written: number, expected: number) => void,
): Promise<boolean> {
  const dest = localPathForSource(url);
  const existing = fileSize(dest);
  if (existing > 0) {
    onPart(existing, existing);
    return false;
  }
  etDir();
  // Keep partials in documents (not cache) so OS cache eviction doesn't wipe progress.
  const partFile = new File(etDir(), `${dest.name}.part`);
  const partUri = partFile.uri;
  const resumable = createDownloadResumable(
    url,
    partUri,
    // BACKGROUND: continues while app is suspended; FOREGROUND dies when leaving the app.
    { sessionType: FileSystemSessionType.BACKGROUND },
    (data: DownloadProgressData) => {
      if (abortRequested) return;
      const expected = data.totalBytesExpectedToWrite > 0 ? data.totalBytesExpectedToWrite : 0;
      onPart(data.totalBytesWritten, expected);
    },
  );
  activeResumables.set(url, resumable);
  try {
    if (abortRequested) throw new DownloadCancelledError();
    const result = await resumable.downloadAsync();
    if (abortRequested) throw new DownloadCancelledError();
    if (!result || (result.status !== 200 && result.status !== 206)) {
      throw new Error(`Download failed (${result?.status ?? 'unknown'}) for ${url.slice(0, 80)}`);
    }
    await moveAsync({ from: partUri, to: dest.uri });
    const finalSize = fileSize(dest);
    onPart(finalSize, finalSize);
    return true;
  } finally {
    activeResumables.delete(url);
  }
}

async function fetchHttpParallel(
  callback: (downloadProgress: number) => void,
  urls: string[],
): Promise<boolean[]> {
  const sizes = await Promise.all(urls.map((url) => headContentLength(url)));
  const onDisk = urls.map((url) => fileSize(localPathForSource(url)));
  let totalBytes = sizes.reduce((sum, n, i) => sum + (n > 0 ? n : onDisk[i] || 0), 0);
  if (totalBytes <= 0) totalBytes = urls.length;

  const written = new Map<string, number>();
  for (let i = 0; i < urls.length; i++) {
    if (onDisk[i] > 0) written.set(urls[i]!, onDisk[i]!);
  }

  const report = () => {
    if (abortRequested) return;
    let sum = 0;
    for (const url of urls) sum += written.get(url) ?? 0;
    const fraction = totalBytes > 0 ? Math.min(0.99, sum / totalBytes) : 0;
    callback(fraction);
    emitBytes(sum, totalBytes);
  };

  report();

  const flags: boolean[] = [];
  await Promise.all(
    urls.map(async (url, i) => {
      const wasDownloaded = await downloadHttp(url, (partWritten, partExpected) => {
        written.set(url, partWritten);
        if (partExpected > 0 && sizes[i] === 0) {
          totalBytes += partExpected;
        }
        report();
      });
      if (wasDownloaded) {
        const finalSize = fileSize(localPathForSource(url));
        if (finalSize > 0) written.set(url, finalSize);
      }
      flags[i] = wasDownloaded;
      report();
    }),
  );

  if (abortRequested) throw new DownloadCancelledError();
  callback(1);
  emitBytes(totalBytes, totalBytes, 'Ready');
  return flags;
}

/** Delete cached files for these URLs. Shared URLs in `keep` are left on disk. */
export function deleteLocalSources(urls: string[], keep: Set<string> = new Set()): { deleted: string[]; failed: string[] } {
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const url of urls) {
    if (keep.has(url)) continue;
    const dest = localPathForSource(url);
    const targets = [dest, new File(etDir(), `${dest.name}.part`), new File(Paths.cache, filenameFromUri(url))];
    for (const file of targets) {
      try {
        if (file.exists) {
          file.delete();
          deleted.push(file.uri);
        }
      } catch {
        failed.push(file.uri);
      }
    }
  }
  return { deleted, failed };
}

export function sourceStillOnDisk(url: string): boolean {
  try {
    return fileSize(localPathForSource(url)) > 0;
  } catch {
    return false;
  }
}

export function finalizeDownloadedSources(_urls: string[]): void {
  /* files already in react-native-executorch/ */
}

export async function waitUntilSourcesOnDisk(
  urls: string[],
  opts?: { stableMs?: number; intervalMs?: number; shouldStop?: () => boolean },
): Promise<void> {
  const stableMs = opts?.stableMs ?? 400;
  const intervalMs = opts?.intervalMs ?? 200;
  let stableSince = 0;
  for (;;) {
    if (opts?.shouldStop?.() || abortRequested) {
      if (urls.every((u) => sourceStillOnDisk(u))) return;
      throw new DownloadCancelledError();
    }
    if (urls.every((u) => sourceStillOnDisk(u))) {
      if (!stableSince) stableSince = Date.now();
      if (Date.now() - stableSince >= stableMs) return;
    } else {
      stableSince = 0;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/**
 * Parallel HTTP downloads via a BACKGROUND session so transfers survive app suspend.
 * Non-HTTP sources still use the official Expo resource fetcher.
 */
export const WingmanResourceFetcher = {
  async readAsString(path: string) {
    return expoFetcher().ExpoResourceFetcher.readAsString(path);
  },

  async fetch(callback: (downloadProgress: number) => void, ...sources: ResourceSource[]) {
    if (Platform.OS === 'web') {
      throw new Error('ExecuTorch fetch is native-only.');
    }
    abortRequested = false;
    activeSources = sources;
    const http = sources.filter((s): s is string => typeof s === 'string' && /^https?:\/\//.test(s));
    const other = sources.filter((s) => !(typeof s === 'string' && /^https?:\/\//.test(s)));

    if (http.length && http.every((u) => sourceStillOnDisk(u)) && other.length === 0) {
      console.log('[et] files already on disk', http.length);
      callback(1);
      emitBytes(1, 1, 'Ready');
      return {
        paths: http.map((u) => barePath(localPathForSource(u).uri)),
        wasDownloaded: http.map(() => false),
      };
    }

    const abortP = new Promise<never>((_, reject) => {
      abortWaiter = reject;
    });

    try {
      if (abortRequested) throw new DownloadCancelledError();

      const paths: string[] = [];
      const wasDownloaded: boolean[] = [];

      if (http.length) {
        const flags = await Promise.race([fetchHttpParallel(callback, http), abortP]);
        for (let i = 0; i < http.length; i++) {
          paths.push(barePath(localPathForSource(http[i]!).uri));
          wasDownloaded.push(flags[i] ?? false);
        }
      }

      if (other.length) {
        const { ExpoResourceFetcher } = expoFetcher();
        const result = await Promise.race([
          ExpoResourceFetcher.fetch((p) => {
            if (abortRequested) return;
            callback(p);
            emitBytes(p, 1);
          }, ...other),
          abortP,
        ]);
        paths.push(...result.paths);
        wasDownloaded.push(...result.wasDownloaded);
      }

      console.log('[et] fetch done', paths.length);
      callback(1);
      return { paths, wasDownloaded };
    } catch (e) {
      if (abortRequested || isInterrupt(e)) throw new DownloadCancelledError();
      throw e;
    } finally {
      abortWaiter = null;
      activeSources = [];
      activeResumables.clear();
      abortRequested = false;
    }
  },
};
