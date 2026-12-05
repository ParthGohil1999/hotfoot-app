import * as Device from 'expo-device';
import { Directory, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { ModelCard, ModelKind } from '@/lib/inference/types';
import { collectHttpSources, resolveEtConfig, STARTER_MODELS } from '@/lib/models/et-catalog';
import { getDb } from '@/lib/storage/db';
import AsyncStorage from '@react-native-async-storage/async-storage';

export { STARTER_MODELS, OCR_LANGUAGES } from '@/lib/models/et-catalog';

export function ramTierGb(): number {
  const total = Device.totalMemory;
  if (!total) return 6;
  return Math.round(total / (1024 * 1024 * 1024));
}

export function warnIfTooBig(model: ModelCard): string | null {
  const ram = ramTierGb();
  if (ram < model.minRamGb) {
    return `This phone has about ${ram} GB RAM. ${model.name} wants ${model.minRamGb} GB+. Download may fail to load.`;
  }
  return null;
}

export function modelsDir(): Directory {
  const dir = new Directory(Paths.document, 'et-models');
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    /* exists */
  }
  return dir;
}

export function cactusLegacyDir(): Directory {
  return new Directory(Paths.document, 'cactus-models');
}

export function cactusLegacyCache(): Directory {
  return new Directory(Paths.cache, 'cactus-cq-zips');
}

export function hasLegacyCq(): boolean {
  try {
    return cactusLegacyDir().exists || cactusLegacyCache().exists;
  } catch {
    return false;
  }
}

export async function leftoverCqPresent(): Promise<boolean> {
  if (hasLegacyCq()) return true;
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ slug: string; path: string }>('SELECT slug, path FROM installed_models');
    return rows.some(
      (r) =>
        r.path.includes('cactus-models') ||
        !STARTER_MODELS.some((m) => m.slug === r.slug && !m.unavailableReason),
    );
  } catch {
    return false;
  }
}

export async function wipeLegacyCq(): Promise<void> {
  try {
    if (cactusLegacyDir().exists) cactusLegacyDir().delete();
  } catch {
    /* ignore */
  }
  try {
    if (cactusLegacyCache().exists) cactusLegacyCache().delete();
  } catch {
    /* ignore */
  }
  try {
    const db = await getDb();
    const keep = STARTER_MODELS.filter((m) => !m.unavailableReason).map((m) => m.slug);
    if (keep.length) {
      const ph = keep.map(() => '?').join(',');
      await db.runAsync(`DELETE FROM installed_models WHERE slug NOT IN (${ph})`, ...keep);
    }
  } catch {
    /* ignore */
  }
}

export async function listInstalled(): Promise<{ slug: string; kind: string; path: string }[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ slug: string; kind: string; path: string }>(
    'SELECT slug, kind, path FROM installed_models',
  );
  return rows.filter((r) => STARTER_MODELS.some((m) => m.slug === r.slug && !m.unavailableReason));
}

export async function markInstalled(model: ModelCard, path: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO installed_models (slug, kind, path, size_mb, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET path = excluded.path',
    model.slug,
    model.kind,
    path,
    model.sizeMb,
    Date.now(),
  );
}

export async function removeInstalled(slug: string): Promise<void> {
  const card = STARTER_MODELS.find((m) => m.slug === slug);
  if (!card) {
    const db = await getDb();
    await db.runAsync('DELETE FROM installed_models WHERE slug = ?', slug);
    return;
  }
  const cfg = resolveEtConfig(card);
  const urls = collectHttpSources(cfg);
  const others = (await listInstalled()).filter((r) => r.slug !== slug);
  const keep = new Set<string>();
  for (const row of others) {
    const other = STARTER_MODELS.find((m) => m.slug === row.slug);
    if (!other) continue;
    for (const u of collectHttpSources(resolveEtConfig(other))) keep.add(u);
  }
  const { deleteLocalSources, sourceStillOnDisk } = require('@/lib/models/et-fetch') as typeof import('@/lib/models/et-fetch');
  const { failed } = deleteLocalSources(urls, keep);
  const leftover = urls.filter((u) => !keep.has(u) && sourceStillOnDisk(u));
  if (failed.length || leftover.length) {
    throw new Error('Could not delete model files from storage. Close the app and try Remove again.');
  }
  const db = await getDb();
  await db.runAsync('DELETE FROM installed_models WHERE slug = ?', slug);
}

export type DownloadProgress = {
  fraction: number;
  downloadedBytes: number;
  totalBytes: number;
  bytesPerSec: number;
  note?: string;
};

export type DownloadQueueSnap = import('@/lib/models/download-count').DownloadQueueSnap;

export { activeDownloadCount, activeDownloadSlugs } from '@/lib/models/download-count';

type QueueJob = {
  model: ModelCard;
  onProgress: (p: DownloadProgress) => void;
  opts?: { force?: boolean };
  resolve: (slug: string) => void;
  reject: (err: unknown) => void;
  cancelled?: boolean;
};

const queue: QueueJob[] = [];
let activeJob: QueueJob | null = null;
const queueListeners = new Set<(s: DownloadQueueSnap) => void>();
const progressBySlug: Record<string, DownloadProgress> = {};
const progressListeners = new Set<(s: Record<string, DownloadProgress>) => void>();

export function getDownloadProgress(): Record<string, DownloadProgress> {
  return { ...progressBySlug };
}

export function onDownloadProgress(cb: (s: Record<string, DownloadProgress>) => void): () => void {
  progressListeners.add(cb);
  cb(getDownloadProgress());
  return () => {
    progressListeners.delete(cb);
  };
}

function emitProgress() {
  const snap = getDownloadProgress();
  progressListeners.forEach((cb) => cb(snap));
}

function setSlugProgress(slug: string, p: DownloadProgress) {
  progressBySlug[slug] = p;
  emitProgress();
}

function clearSlugProgress(slug: string) {
  if (!(slug in progressBySlug)) return;
  delete progressBySlug[slug];
  emitProgress();
}


const PENDING_DOWNLOADS_KEY = 'wingman.pendingModelDownloads';

async function persistPendingDownloads(): Promise<void> {
  const slugs = [
    ...(activeJob ? [activeJob.model.slug] : []),
    ...queue.map((j) => j.model.slug),
  ];
  try {
    if (!slugs.length) {
      await AsyncStorage.removeItem(PENDING_DOWNLOADS_KEY);
    } else {
      await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(slugs));
    }
  } catch {
    /* ignore */
  }
}

async function readPendingDownloadSlugs(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_DOWNLOADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

let resumePendingInflight: Promise<void> | null = null;

/** Re-queue model downloads interrupted by process death (task-switcher swipe / kill). */
export async function resumePendingDownloads(): Promise<void> {
  if (resumePendingInflight) return resumePendingInflight;
  resumePendingInflight = (async () => {
  const slugs = await readPendingDownloadSlugs();
  if (!slugs.length) return;
  const installed = new Set((await listInstalled().catch(() => [])).map((r) => r.slug));
  const remaining: string[] = [];
  for (const slug of slugs) {
    if (installed.has(slug)) continue;
    const model = STARTER_MODELS.find((m) => m.slug === slug);
    if (!model || model.unavailableReason) continue;
    if (isQueuedOrActive(slug)) {
      remaining.push(slug);
      continue;
    }
    remaining.push(slug);
    void downloadModel(model, () => {}).catch((e) => {
      console.log('[et] resume pending failed', slug, e);
    });
  }
  try {
    if (!remaining.length) await AsyncStorage.removeItem(PENDING_DOWNLOADS_KEY);
    else await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(remaining));
  } catch {
    /* ignore */
  }
  })();
  try {
    await resumePendingInflight;
  } finally {
    resumePendingInflight = null;
  }
}

export function getDownloadQueue(): DownloadQueueSnap {
  return { active: activeJob?.model.slug ?? null, queued: queue.map((j) => j.model.slug) };
}

export function onDownloadQueue(cb: (s: DownloadQueueSnap) => void): () => void {
  queueListeners.add(cb);
  cb(getDownloadQueue());
  return () => {
    queueListeners.delete(cb);
  };
}

function emitQueue() {
  const snap = getDownloadQueue();
  queueListeners.forEach((cb) => cb(snap));
  void persistPendingDownloads();
}

function isQueuedOrActive(slug: string): boolean {
  return activeJob?.model.slug === slug || queue.some((j) => j.model.slug === slug);
}

async function markInstalledIfFilesPresent(model: ModelCard): Promise<void> {
  const cfg = resolveEtConfig(model);
  const sources = collectHttpSources(cfg);
  const { sourceStillOnDisk, finalizeDownloadedSources } = require('@/lib/models/et-fetch') as typeof import('@/lib/models/et-fetch');
  if (!sources.length || !sources.every((u) => sourceStillOnDisk(u))) return;
  finalizeDownloadedSources(sources);
  await markInstalled(model, model.slug);
  console.log('[et] marked installed after stop', model.slug);
}

export function cancelModelDownload(slug: string): void {
  const { DownloadCancelledError } = require('@/lib/models/et-fetch') as typeof import('@/lib/models/et-fetch');
  const idx = queue.findIndex((j) => j.model.slug === slug);
  if (idx >= 0) {
    const [job] = queue.splice(idx, 1);
    if (job) clearSlugProgress(job.model.slug);
    job?.reject(new DownloadCancelledError());
    emitQueue();
    return;
  }
  if (activeJob?.model.slug === slug) {
    const job = activeJob;
    job.cancelled = true;
    const { abortActiveFetch } = require('@/lib/models/et-fetch') as typeof import('@/lib/models/et-fetch');
    abortActiveFetch();
    activeJob = null;
    clearSlugProgress(slug);
    emitQueue();
    job.reject(new DownloadCancelledError());
    void markInstalledIfFilesPresent(job.model).catch((e) => {
      console.log('[et] mark after stop failed', slug, e);
    });
  }
}

export async function downloadModel(
  model: ModelCard,
  onProgress: (p: DownloadProgress) => void,
  opts?: { force?: boolean },
): Promise<string> {
  if (isQueuedOrActive(model.slug)) {
    throw new Error('This model is already downloading.');
  }
  return new Promise((resolve, reject) => {
    setSlugProgress(model.slug, {
      fraction: 0,
      downloadedBytes: 0,
      totalBytes: Math.max(1, model.sizeMb) * 1024 * 1024,
      bytesPerSec: 0,
      note: 'Queued',
    });
    queue.push({ model, onProgress, opts, resolve, reject });
    emitQueue();
    void pumpDownloads();
  });
}

async function pumpDownloads(): Promise<void> {
  if (activeJob) return;
  const next = queue.shift();
  if (!next) {
    emitQueue();
    return;
  }
  activeJob = next;
  emitQueue();
  try {
    const slug = await runDownload(
      next.model,
      (p) => {
        setSlugProgress(next.model.slug, p);
        next.onProgress(p);
      },
      next.opts,
    );
    if (!next.cancelled) next.resolve(slug);
  } catch (e) {
    if (!next.cancelled) next.reject(e);
  } finally {
    clearSlugProgress(next.model.slug);
    if (activeJob === next) {
      activeJob = null;
      emitQueue();
    }
    void pumpDownloads();
  }
}

async function runDownload(
  model: ModelCard,
  onProgress: (p: DownloadProgress) => void,
  _opts?: { force?: boolean },
): Promise<string> {
  if (model.unavailableReason) throw new Error(model.unavailableReason);
  if (Platform.OS === 'web') throw new Error('Models download on iOS/Android only.');
  const { bootstrapExecutorch } = require('@/lib/et/bootstrap') as typeof import('@/lib/et/bootstrap');
  bootstrapExecutorch();
  const etFetch = require('@/lib/models/et-fetch') as typeof import('@/lib/models/et-fetch');
  const { WingmanResourceFetcher, DownloadCancelledError, onFetchBytes } = etFetch;
  const cfg = resolveEtConfig(model);
  const sources = collectHttpSources(cfg);
  if (!sources.length) throw new Error('No download URLs for this model.');
  const catalogBytes = Math.max(1, model.sizeMb) * 1024 * 1024;
  if (_opts?.force) {
    etFetch.deleteLocalSources(sources);
  }
  let lastAt = Date.now();
  let lastBytes = 0;
  let bytesPerSec = 0;
  let realByteProgress = false;
  onFetchBytes((e) => {
    if (e.totalBytes <= 0) return;
    realByteProgress = true;
    const now = Date.now();
    const dt = (now - lastAt) / 1000;
    if (dt >= 0.25) {
      const instant = Math.max(0, (e.downloadedBytes - lastBytes) / dt);
      bytesPerSec = bytesPerSec > 0 ? bytesPerSec * 0.6 + instant * 0.4 : instant;
      lastAt = now;
      lastBytes = e.downloadedBytes;
    }
    onProgress({
      fraction: Math.min(0.99, e.downloadedBytes / e.totalBytes),
      downloadedBytes: e.downloadedBytes,
      totalBytes: e.totalBytes,
      bytesPerSec,
      note: 'Downloading',
    });
  });
  onProgress({ fraction: 0, downloadedBytes: 0, totalBytes: catalogBytes, bytesPerSec: 0, note: 'Downloading' });
  try {
    await WingmanResourceFetcher.fetch((fraction) => {
      if (realByteProgress) return;
      const downloadedBytes = Math.min(catalogBytes, Math.max(0, fraction) * catalogBytes);
      const now = Date.now();
      const dt = (now - lastAt) / 1000;
      if (dt >= 0.25) {
        const instant = Math.max(0, (downloadedBytes - lastBytes) / dt);
        bytesPerSec = bytesPerSec > 0 ? bytesPerSec * 0.6 + instant * 0.4 : instant;
        lastAt = now;
        lastBytes = downloadedBytes;
      }
      onProgress({
        fraction: Math.min(0.99, fraction),
        downloadedBytes,
        totalBytes: catalogBytes,
        bytesPerSec,
        note: 'Downloading',
      });
    }, ...sources);
    console.log('[et] runDownload fetch returned', model.slug);
  } catch (e) {
    if (e instanceof DownloadCancelledError && _opts?.force) {
      try {
        const db = await getDb();
        await db.runAsync('DELETE FROM installed_models WHERE slug = ?', model.slug);
      } catch {
        /* ignore */
      }
    }
    throw e;
  } finally {
    onFetchBytes(null);
  }
  onProgress({
    fraction: 1,
    downloadedBytes: Math.max(catalogBytes, lastBytes),
    totalBytes: Math.max(catalogBytes, lastBytes),
    bytesPerSec,
  });
  await markInstalled(model, model.slug);
  console.log('[et] runDownload installed', model.slug);
  return model.slug;
}

export function kindFromSlug(slug: string): ModelKind {
  return STARTER_MODELS.find((m) => m.slug === slug)?.kind ?? 'llm';
}

export function modelPath(slug: string): string {
  return slug;
}
