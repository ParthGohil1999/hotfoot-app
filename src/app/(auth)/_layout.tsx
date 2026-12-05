import { ActivityIndicator, StyleSheet } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { useEffect, useState } from 'react';

import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/lib/auth/session';
import { getOnboardingModelsComplete } from '@/lib/onboarding/state';

export default function AuthLayout() {
  const { session, ready } = useAuth();
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);

  useEffect(() => {
    if (!session) {
      setOnboardingDone(null);
      return;
    }
    void getOnboardingModelsComplete().then(setOnboardingDone);
  }, [session]);

  if (ready && session) {
    if (onboardingDone === null) {
      return (
        <Screen>
          <ActivityIndicator color="#7EB0FF" style={styles.center} />
        </Screen>
      );
    }
    if (!onboardingDone) return <Redirect href={'/(onboarding)/models' as never} />;
    return <Redirect href="/(app)/chat" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

const styles = StyleSheet.create({
  center: { flex: 1 },
});
