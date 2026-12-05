import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, collection, doc, getDocs, setDoc, deleteDoc, type Firestore } from 'firebase/firestore';

export type FlowDefinition = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  variables: { name: string; defaultValue?: string; description?: string }[];
  blocks: { id: string; kind: string; config: Record<string, string> }[];
  examples?: { prompt: string; call?: string }[];
  triggers?: string[];
  updatedAt?: number;
  cloudId?: string | null;
};

function cfg() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim(),
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim(),
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim(),
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim(),
  };
}

export function firebaseReady() {
  const c = cfg();
  return Boolean(c.apiKey && c.projectId && c.appId && c.authDomain);
}

function requireFirebase(): FirebaseApp {
  if (!firebaseReady()) {
    throw new Error(
      'Firebase is not configured. Fill NEXT_PUBLIC_FIREBASE_* in web/.env.local, then restart npm run dev.',
    );
  }
  if (getApps().length) return getApps()[0];
  return initializeApp(cfg());
}

export function auth(): Auth {
  const app = requireFirebase();
  if (typeof window === 'undefined') return getAuth(app);
  try {
    // firebase 12.17.x closes IndexedDB when the Google popup hides this tab
    // ("Database is closing/hidden"). localStorage persistence avoids that.
    return initializeAuth(app, {
      persistence: browserLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export function db(): Firestore {
  return getFirestore(requireFirebase());
}

export async function signInGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth(), provider);
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth());
}

function uid(user: User) {
  return user.email ?? user.uid;
}

function flowsCol(user: User) {
  return collection(db(), 'users', uid(user), 'flows');
}

export async function listFlows(user: User): Promise<FlowDefinition[]> {
  const snap = await getDocs(flowsCol(user));
  return snap.docs.map((d) => ({ ...(d.data() as FlowDefinition), cloudId: d.id }));
}

export async function saveFlow(user: User, flow: FlowDefinition) {
  const id = flow.cloudId ?? flow.id;
  await setDoc(doc(flowsCol(user), id), { ...flow, cloudId: id, updatedAt: Date.now() }, { merge: true });
}

export async function deleteFlow(user: User, id: string) {
  await deleteDoc(doc(flowsCol(user), id));
}

export function emptyFlow(): FlowDefinition {
  return {
    id: `flow-${Date.now()}`,
    name: '',
    description: '',
    enabled: true,
    variables: [],
    blocks: [],
    updatedAt: Date.now(),
    cloudId: null,
  };
}

/** Map Firebase / IndexedDB noise to something actionable in the UI. */
export function authErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/database is closing|closing\/hidden|indexeddb|idb/i.test(msg)) {
    return 'Google sign-in hit a Firebase Auth bug. Hard-refresh this tab and try again.';
  }
  if (/api-key-not-valid|invalid-api-key/i.test(msg)) {
    return 'Invalid Firebase API key. Check NEXT_PUBLIC_FIREBASE_* in web/.env and restart npm run dev.';
  }
  if (/auth\/unauthorized-domain|unauthorized domain/i.test(msg)) {
    return 'Add localhost to Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (/auth\/operation-not-allowed|operation-not-allowed/i.test(msg)) {
    return 'Enable Google sign-in in Firebase Console → Authentication → Sign-in method.';
  }
  if (/auth\/popup-closed-by-user|popup-closed/i.test(msg)) {
    return 'Sign-in popup was closed before finishing.';
  }
  return msg;
}
