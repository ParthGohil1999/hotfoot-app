/**
 * Marketplace — published tools in Firebase Firestore.
 * Stripe stays off until store payments docs ship.
 */
import {
  cloudReady,
  listMyPublishedTools,
  listPublishedTools,
  publishToolToCloud,
  type CloudTool,
} from '@/lib/tools/cloud';
import type { DeclarativeTool } from '@/lib/tools/types';

export type PublishedTool = {
  id: string;
  name: string;
  priceCents: number;
  creatorId: string;
};

export async function listPublished(): Promise<PublishedTool[]> {
  const rows = await listPublishedTools();
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    priceCents: 0,
    creatorId: t.ownerEmail,
  }));
}

export async function publishTool(body: unknown, ownerEmail?: string): Promise<void> {
  const tool = body as DeclarativeTool;
  if (!tool?.id || !tool?.name) throw new Error('Nothing to publish.');
  await publishToolToCloud(tool, ownerEmail ?? '');
}

export function paymentsEnabled(): boolean {
  return false;
}

export function marketplaceReady(): boolean {
  return cloudReady();
}

export type { CloudTool };
export { listPublishedTools, listMyPublishedTools };
