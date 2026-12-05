/** One-shot foreground GPS. Prompts When-In-Use the first time. */
export async function tryGps(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000,
      requiredAccuracy: 800,
    });
    if (last) {
      return { latitude: last.coords.latitude, longitude: last.coords.longitude };
    }
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    return null;
  }
}

export function wttrGpsCity(coords: { latitude: number; longitude: number }): string {
  return `~${coords.latitude.toFixed(4)},${coords.longitude.toFixed(4)}`;
}
