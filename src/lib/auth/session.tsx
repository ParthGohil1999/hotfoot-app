import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import {
  firebaseAuthReady,
  getFirebaseUser,
  linkAppleToFirebase,
  linkGoogleToFirebase,
  restoreFirebaseGoogleSession,
  waitForFirebaseAuth,
} from '@/lib/firebase/auth';

const SESSION_KEY = 'wingman.session';
/** Cleared on uninstall; Keychain/SecureStore is not. Detects reinstall. */
const INSTALL_MARK_KEY = 'wingman.install.v1';

export type Session = { provider: 'google' | 'apple'; email?: string; name?: string };

type AuthCtx = {
  session: Session | null;
  ready: boolean;
  signInGoogle: () => Promise<void>;
  signInApple: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

async function clearGoogleSdkSession(): Promise<void> {
  try {
    const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
    GoogleSignin.configure({
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    });
    await GoogleSignin.signOut();
  } catch {
    /* ignore */
  }
}

async function clearFirebaseSession(): Promise<void> {
  if (!firebaseAuthReady()) return;
  try {
    const { signOut: fbSignOut } = await import('firebase/auth');
    const { getFirebaseAuth } = await import('@/lib/firebase/app');
    await fbSignOut(getFirebaseAuth());
  } catch {
    /* ignore */
  }
}

async function wipeLocalSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
  await clearGoogleSdkSession();
  await clearFirebaseSession();
}

/**
 * iOS Keychain (SecureStore) survives uninstall; AsyncStorage does not.
 * Fresh install → drop any leftover Keychain session so login/Firebase stay in sync.
 */
async function bootstrapSession(): Promise<Session | null> {
  const installMark = await AsyncStorage.getItem(INSTALL_MARK_KEY).catch(() => null);
  if (!installMark) {
    await wipeLocalSession();
    await AsyncStorage.setItem(INSTALL_MARK_KEY, '1').catch(() => {});
    return null;
  }

  const raw = await SecureStore.getItemAsync(SESSION_KEY).catch(() => null);
  if (!raw) return null;

  let saved: Session;
  try {
    saved = JSON.parse(raw) as Session;
  } catch {
    await wipeLocalSession();
    return null;
  }

  if (!firebaseAuthReady()) {
    // No cloud — keep local session for UI-only features.
    return saved;
  }

  // Wait for Firebase persistence (AsyncStorage) or silent Google restore.
  let user = await waitForFirebaseAuth();
  if (!user && saved.provider === 'google') {
    user = await restoreFirebaseGoogleSession();
  }
  if (!user) user = getFirebaseUser();

  if (!user) {
    // Local Keychain said logged in, but Firebase is gone (typical after reinstall
    // if install mark somehow survived, or Firebase restore failed).
    await wipeLocalSession();
    return null;
  }

  return saved;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await bootstrapSession();
        if (!cancelled) setSession(next);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !session || !firebaseAuthReady()) return;
    if (getFirebaseUser()) return;
    if (session.provider === 'google') {
      void restoreFirebaseGoogleSession().then((user) => {
        if (!user) {
          void wipeLocalSession().then(() => setSession(null));
        }
      });
      return;
    }
    // Apple has no silent restore — Keychain-only leftovers must not stay "logged in".
    void wipeLocalSession().then(() => setSession(null));
  }, [ready, session?.provider, session]);

  const value = useMemo<AuthCtx>(
    () => ({
      session,
      ready,
      async signInGoogle() {
        const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin');
        GoogleSignin.configure({
          webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
          iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        });
        if (Platform.OS === 'android') {
          await GoogleSignin.hasPlayServices();
        }
        const result = await GoogleSignin.signIn();
        if (!isSuccessResponse(result)) return;
        const account = result.data.user;
        const idToken = result.data.idToken;
        if (firebaseAuthReady() && idToken) {
          await linkGoogleToFirebase(idToken);
        } else if (firebaseAuthReady() && !idToken) {
          throw new Error('Google did not return an ID token. Try again.');
        }
        const next: Session = {
          provider: 'google',
          email: account?.email ?? undefined,
          name: account?.name ?? undefined,
        };
        await AsyncStorage.setItem(INSTALL_MARK_KEY, '1').catch(() => {});
        await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
        setSession(next);
      },
      async signInApple() {
        if (Platform.OS !== 'ios') throw new Error('Sign in with Apple is required on iOS when Google is offered.');
        const cred = await AppleAuthentication.signInAsync({
          requestedScopes: [
            AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
            AppleAuthentication.AppleAuthenticationScope.EMAIL,
          ],
        });
        if (firebaseAuthReady() && cred.identityToken) {
          await linkAppleToFirebase(cred.identityToken);
        } else if (firebaseAuthReady() && !cred.identityToken) {
          throw new Error('Apple did not return an identity token. Try again.');
        }
        const next: Session = {
          provider: 'apple',
          email: cred.email ?? undefined,
          name: cred.fullName?.givenName ?? undefined,
        };
        await AsyncStorage.setItem(INSTALL_MARK_KEY, '1').catch(() => {});
        await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
        setSession(next);
      },
      async signOut() {
        await wipeLocalSession();
        setSession(null);
      },
    }),
    [ready, session],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
