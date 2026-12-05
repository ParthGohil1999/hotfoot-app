import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/lib/auth/session';

export default function OnboardingLayout() {
  const { session, ready } = useAuth();
  if (ready && !session) return <Redirect href="/(auth)/sign-in" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
