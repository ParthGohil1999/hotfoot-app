import { getApp, getApps, initializeApp } from 'firebase/app';
import { collection, doc, getDocs, getFirestore, setDoc, deleteDoc } from 'firebase/firestore';

import type { FlowDefinition } from '@/lib/flows/schema';
import { saveFlow, listFlows, getFlow } from '@/lib/flows/store';

function configured(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY &&
      process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  );
}

function db() {
  const cfg = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  };
  const app = getApps().length ? getApp() : initializeApp(cfg);
  return getFirestore(app);
}

function flowsCol(uid: string) {
  return collection(db(), 'users', uid, 'flows');
}

export function flowSyncReady(): boolean {
  return configured();
}

export async function pullFlowsFromCloud(uid: string): Promise<number> {
  if (!configured()) return 0;
  const snap = await getDocs(flowsCol(uid));
  let n = 0;
  for (const d of snap.docs) {
    const data = d.data() as FlowDefinition;
    const local = await getFlow(data.id);
    if (local?.updatedAt && data.updatedAt && local.updatedAt > data.updatedAt) continue;
    await saveFlow({ ...data, cloudId: d.id });
    n += 1;
  }
  return n;
}

export async function pushFlowToCloud(uid: string, flow: FlowDefinition): Promise<string> {
  if (!configured()) throw new Error('Firebase not configured');
  const id = flow.cloudId ?? flow.id;
  await setDoc(doc(flowsCol(uid), id), { ...flow, updatedAt: Date.now() }, { merge: true });
  await saveFlow({ ...flow, cloudId: id, updatedAt: Date.now() });
  return id;
}

export async function deleteFlowFromCloud(uid: string, cloudId: string): Promise<void> {
  if (!configured()) return;
  await deleteDoc(doc(flowsCol(uid), cloudId));
}

export async function syncAllFlows(uid: string): Promise<{ pulled: number; pushed: number }> {
  if (!configured()) return { pulled: 0, pushed: 0 };
  const pulled = await pullFlowsFromCloud(uid);
  const local = await listFlows();
  let pushed = 0;
  for (const f of local) {
    if (!f.cloudId) {
      await pushFlowToCloud(uid, f);
      pushed += 1;
    }
  }
  return { pulled, pushed };
}
