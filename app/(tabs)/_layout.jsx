// app/(tabs)/_layout.jsx
import React from "react";
import { Stack } from "expo-router";

export default function TabsLayout() {
  // You don’t want visible tabs → so just render a Stack instead
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="home" />
      <Stack.Screen name="trips" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}
