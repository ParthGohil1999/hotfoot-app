import {
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  type User,
} from 'firebase/auth';
import { Platform } from 'react-native';

import { firebaseConfigured, getFirebaseAuth } from '@/lib/firebase/app';

export function firebaseAuthReady(): boolean {
  return firebaseConfigured();
}

export function getFirebaseUser(): User | null {
  if (!firebaseConfigured()) return null;
  try {
    return getFirebaseAuth().currentUser;
  } catch {
    return null;
  }
}

export function waitForFirebaseAuth(): Promise<User | null> {
  if (!firebaseConfigured()) return Promise.resolve(null);
  const auth = getFirebaseAuth();
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function linkGoogleToFirebase(idToken: string): Promise<User> {
  const cred = GoogleAuthProvider.credential(idToken);
  const result = await signInWithCredential(getFirebaseAuth(), cred);
  return result.user;
}

export async function linkAppleToFirebase(identityToken: string, nonce?: string): Promise<User> {
  const provider = new OAuthProvider('apple.com');
  const cred = provider.credential({ idToken: identityToken, rawNonce: nonce });
  const result = await signInWithCredential(getFirebaseAuth(), cred);
  return result.user;
}

/** Restore Firebase session after app relaunch when Google was used. */
export async function restoreFirebaseGoogleSession(): Promise<User | null> {
  if (!firebaseConfigured() || Platform.OS === 'web') return null;
  if (getFirebaseUser()) return getFirebaseUser();
  try {
    const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
    GoogleSignin.configure({
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    });
    const silent = await GoogleSignin.signInSilently();
    const idToken = silent.data?.idToken;
    if (!idToken) return null;
    return linkGoogleToFirebase(idToken);
  } catch {
    return null;
  }
}
