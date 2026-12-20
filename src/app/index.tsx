import { ActivityIndicator, Platform, StyleSheet } from 'react-native';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/lib/auth/session';
import { getOnboardingModelsComplete } from '@/lib/onboarding/state';

export default function Index() {
  // Isolated direct-runtime qualification only; never bypass the application route in normal builds.
  if (Platform.OS !== 'web' &&
      process.env.EXPO_PUBLIC_WINGMAN_RESEARCH === '1' &&
      process.env.EXPO_PUBLIC_WINGMAN_RESEARCH_QUALIFICATION === '1') {
    return <Redirect href={(process.env.EXPO_PUBLIC_WINGMAN_RESEARCH_BATCH === '1' ? '/research-batch' : '/research-qualification') as never} />;
  }
  return <AppIndex />;
}

function AppIndex() {
  const { session, ready } = useAuth();
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);

  useEffect(() => {
    if (!session) {
      setOnboardingDone(null);
      return;
    }
    void getOnboardingModelsComplete().then(setOnboardingDone);
  }, [session]);

  if (!ready || (session && onboardingDone === null)) {
    return (
      <Screen>
        <ActivityIndicator color="#7EB0FF" style={styles.center} />
      </Screen>
    );
  }
  if (!session) return <Redirect href="/(auth)/sign-in" />;
  if (!onboardingDone) return <Redirect href={'/(onboarding)/models' as never} />;
  return <Redirect href="/(app)/chat" />;
}

const styles = StyleSheet.create({
  center: { flex: 1 },
});
