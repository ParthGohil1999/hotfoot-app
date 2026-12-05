import { getApp, getApps, initializeApp } from 'firebase/app';
import { collection, doc, getDoc, getDocs, getFirestore, query, setDoc, where } from 'firebase/firestore';

import type { DeclarativeTool, ToolInputField, ToolStep } from '@/lib/tools/types';

const COL = 'published_tools';

export type CloudTool = DeclarativeTool & { ownerEmail: string; fromCloud: true };

function configured(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY && process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID && process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  );
}

function db() {
  if (!configured()) {
    throw new Error('Firebase is not set up. Add EXPO_PUBLIC_FIREBASE_API_KEY, PROJECT_ID, and APP_ID to .env.');
  }
  const cfg = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  };
  const app = getApps().length ? getApp() : initializeApp(cfg);
  return getFirestore(app);
}

function asCloud(id: string, data: Record<string, unknown>): CloudTool {
  const definition = (data.definition ?? {}) as {
    inputs?: ToolInputField[];
    steps?: ToolStep[];
    domainAllowlist?: string[];
    needsNetwork?: boolean;
  };
  return {
    id,
    name: String(data.name ?? 'tool'),
    description: String(data.description ?? ''),
    enabled: true,
    needsNetwork: Boolean(definition.needsNetwork),
    inputs: Array.isArray(definition.inputs) ? definition.inputs : [],
    steps: Array.isArray(definition.steps) ? definition.steps : [],
    domainAllowlist: Array.isArray(definition.domainAllowlist) ? definition.domainAllowlist : [],
    archived: false,
    publishedId: id,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    ownerEmail: String(data.ownerEmail ?? ''),
    fromCloud: true,
  };
}

export function cloudReady(): boolean {
  return configured();
}

export async function listPublishedTools(): Promise<CloudTool[]> {
  if (!configured()) return [];
  const snap = await getDocs(collection(db(), COL));
  return snap.docs.map((d) => asCloud(d.id, d.data() as Record<string, unknown>));
}

export async function listMyPublishedTools(email: string): Promise<CloudTool[]> {
  if (!configured() || !email) return [];
  const q = query(collection(db(), COL), where('ownerEmail', '==', email));
  const snap = await getDocs(q);
  return snap.docs.map((d) => asCloud(d.id, d.data() as Record<string, unknown>));
}

export async function getPublishedTool(id: string): Promise<CloudTool | null> {
  if (!configured()) return null;
  const snap = await getDoc(doc(db(), COL, id));
  if (!snap.exists()) return null;
  return asCloud(snap.id, snap.data() as Record<string, unknown>);
}

export async function publishToolToCloud(tool: DeclarativeTool, ownerEmail: string): Promise<string> {
  if (tool.id.startsWith('builtin-') || tool.builtin) {
    throw new Error('Built-in tools cannot be published.');
  }
  if (!ownerEmail) throw new Error('Sign in to publish.');
  const id = tool.publishedId || `pub-${tool.id}`;
  await setDoc(doc(db(), COL, id), {
    name: tool.name,
    description: tool.description,
    ownerEmail,
    createdAt: tool.createdAt ?? Date.now(),
    definition: {
      inputs: tool.inputs,
      steps: tool.steps,
      domainAllowlist: tool.domainAllowlist,
      needsNetwork: tool.needsNetwork,
    },
  });
  return id;
}
