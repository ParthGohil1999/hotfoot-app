import { Platform } from 'react-native';

/** Call before any other ExecuTorch API. Safe to import on web (no-op). Safe to call more than once. */
export function bootstrapExecutorch(): void {
  if (Platform.OS === 'web') return;
  try {
    const { initExecutorch } = require('react-native-executorch') as typeof import('react-native-executorch');
    const { ExpoResourceFetcher } = require('react-native-executorch-expo-resource-fetcher') as typeof import('react-native-executorch-expo-resource-fetcher');
    initExecutorch({ resourceFetcher: ExpoResourceFetcher });
  } catch (e) {
    console.log('[et] initExecutorch skipped', e);
  }
}

export function nativeEtAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    const { isAvailable } = require('react-native-executorch') as typeof import('react-native-executorch');
    return Boolean(isAvailable);
  } catch {
    return false;
  }
}

export function shutdownExecutorch(): void {
  if (Platform.OS === 'web') return;
  try {
    const { cleanupExecutorch } = require('react-native-executorch') as typeof import('react-native-executorch');
    cleanupExecutorch();
  } catch {
    /* ignore */
  }
}
