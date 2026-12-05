import { Stack } from 'expo-router';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppNavProvider } from '@/components/shell/app-nav';
import { SideDrawer } from '@/components/shell/side-drawer';
import { Screen } from '@/components/ui/screen';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';
import { getOnboardingModelsComplete } from '@/lib/onboarding/state';
import { useJobNotificationNavigation } from '@/lib/schedule/use-job-notification-nav';

export default function AppLayout() {
  const { session, ready } = useAuth();
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  useJobNotificationNavigation();

  useEffect(() => {
    if (!session) {
      setOnboardingDone(null);
      return;
    }
    void getOnboardingModelsComplete().then(setOnboardingDone);
  }, [session]);

  if (ready && !session) return <Redirect href="/(auth)/sign-in" />;
  if (ready && session && onboardingDone === null) {
    return (
      <Screen>
        <ActivityIndicator color="#7EB0FF" style={styles.center} />
      </Screen>
    );
  }
  if (ready && session && onboardingDone === false) return <Redirect href={'/(onboarding)/models' as never} />;

  return (
    <AppNavProvider>
      <View style={styles.root}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Colors.dark.background },
            animation: 'slide_from_right',
          }}>
          <Stack.Screen name="chat" />
          <Stack.Screen name="models" />
          <Stack.Screen name="tools" />
          <Stack.Screen name="tool-detail" />
          <Stack.Screen name="tool-edit" />
          <Stack.Screen name="capability-wizard" />
          <Stack.Screen name="nl-create" />
          <Stack.Screen name="agents" />
          <Stack.Screen name="flow-edit" />
          <Stack.Screen name="mcp" />
          <Stack.Screen name="jobs" />
          <Stack.Screen name="job-edit" />
          <Stack.Screen name="job-detail" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="database" />
        </Stack>
        <SideDrawer />
      </View>
    </AppNavProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.dark.background },
  center: { flex: 1 },
});
