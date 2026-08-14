/**
 * Marketplace client — account + published tools only.
 * Stripe Connect is NOT wired until docs/STORE_PAYMENTS.md is completed.
 */
const BASE = process.env.EXPO_PUBLIC_MARKETPLACE_URL;

export type PublishedTool = {
  id: string;
  name: string;
  priceCents: number;
  creatorId: string;
};

export async function listPublished(): Promise<PublishedTool[]> {
  if (!BASE) return [];
  const res = await fetch(`${BASE}/tools`);
  if (!res.ok) throw new Error('Marketplace unavailable');
  return res.json() as Promise<PublishedTool[]>;
}

export async function publishTool(body: unknown): Promise<void> {
  if (!BASE) throw new Error('Marketplace URL not configured.');
  const res = await fetch(`${BASE}/tools`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Publish failed');
}

export function paymentsEnabled(): boolean {
  return false;
}
