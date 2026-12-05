import 'react-native-gesture-handler';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider } from '@/lib/auth/session';
import { Colors } from '@/constants/theme';
import { bootstrapExecutorch } from '@/lib/et/bootstrap';

bootstrapExecutorch();

SplashScreen.preventAutoHideAsync();

const NavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: Colors.dark.background,
    card: Colors.dark.background,
    text: Colors.dark.text,
    border: Colors.dark.hairline,
    primary: Colors.dark.accent,
  },
};

export default function RootLayout() {
  useEffect(() => {
    bootstrapExecutorch();
    SplashScreen.hideAsync();
    void import('@/lib/storage/db')
      .then((db) => db.getDb())
      .then(() => import('@/lib/flows/store'))
      .then((m) => m.ensureExampleFlow())
      .catch(() => {});
    void import('@/lib/schedule/runner').then((m) => m.catchUpDueJobs()).catch(() => {});
    // Resume model downloads interrupted when the app was swiped away / killed.
    void import('@/lib/models/registry')
      .then((m) => m.resumePendingDownloads())
      .catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={NavTheme}>
        <StatusBar style="light" />
        <AuthProvider>
          <AnimatedSplashOverlay />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.dark.background } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(onboarding)" />
            <Stack.Screen name="(app)" />
          </Stack>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
