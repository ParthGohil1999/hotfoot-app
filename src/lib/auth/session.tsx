import * as AppleAuthentication from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

const SESSION_KEY = 'wingman.session';

export type Session = { provider: 'google' | 'apple'; email?: string; name?: string };

type AuthCtx = {
  session: Session | null;
  ready: boolean;
  signInGoogle: () => Promise<void>;
  signInApple: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(SESSION_KEY)
      .then((raw) => {
        if (raw) setSession(JSON.parse(raw) as Session);
      })
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({
      session,
      ready,
      async signInGoogle() {
        const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
        GoogleSignin.configure({
          webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        });
        await GoogleSignin.hasPlayServices();
        const user = await GoogleSignin.signIn();
        const account = 'data' in user ? user.data?.user : (user as { user?: { email?: string; name?: string } }).user;
        const next: Session = {
          provider: 'google',
          email: account?.email ?? undefined,
          name: account?.name ?? undefined,
        };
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
        const next: Session = {
          provider: 'apple',
          email: cred.email ?? undefined,
          name: cred.fullName?.givenName ?? undefined,
        };
        await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
        setSession(next);
      },
      async signOut() {
        await SecureStore.deleteItemAsync(SESSION_KEY);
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
