export type DownloadQueueSnap = {
  active: string | null;
  queued: string[];
};

type ProgressSnap = {
  fraction?: number;
};

/** Unique slugs currently downloading or queued (dedupes UI progress + queue). */
export function activeDownloadSlugs(progress: Record<string, ProgressSnap>, snap: DownloadQueueSnap): string[] {
  const slugs = new Set<string>();
  if (snap.active) slugs.add(snap.active);
  for (const slug of snap.queued) slugs.add(slug);
  for (const [slug, p] of Object.entries(progress)) {
    if ((p.fraction ?? 0) < 1) slugs.add(slug);
  }
  return [...slugs];
}

export function activeDownloadCount(progress: Record<string, ProgressSnap>, snap: DownloadQueueSnap): number {
  return activeDownloadSlugs(progress, snap).length;
}
