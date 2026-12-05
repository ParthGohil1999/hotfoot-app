import { StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import { useEffect, useState, type ComponentType } from 'react';

export type MapPlace = { latitude: number; longitude: number; title: string };

type MapsMod = typeof import('react-native-maps');

function mapsNativePresent() {
  try {
    return TurboModuleRegistry.get('RNMapsAirModule') != null;
  } catch {
    return false;
  }
}

export function ChatMap({ places }: { places: MapPlace[] }) {
  const first = places[0];
  const [maps, setMaps] = useState<MapsMod | null>(null);

  useEffect(() => {
    if (!mapsNativePresent()) return;
    let live = true;
    void import('react-native-maps')
      .then((mod) => {
        if (live) setMaps(mod);
      })
      .catch(() => {
        if (live) setMaps(null);
      });
    return () => {
      live = false;
    };
  }, []);

  if (!first) return null;

  const MapView = maps?.default as ComponentType<Record<string, unknown>> | undefined;
  const Marker = maps?.Marker as ComponentType<Record<string, unknown>> | undefined;

  if (!MapView || !Marker) {
    return (
      <View style={styles.fallback}>
        {places.map((p, i) => (
          <Text key={`${p.title}-${i}`} style={styles.line}>
            {p.title} · {p.latitude.toFixed(3)}, {p.longitude.toFixed(3)}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: first.latitude,
          longitude: first.longitude,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        }}>
        {places.map((p, i) => (
          <Marker key={`${p.title}-${i}`} coordinate={p} title={p.title} />
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: 180, borderRadius: 22, overflow: 'hidden', marginVertical: 8 },
  fallback: {
    borderRadius: 22,
    padding: 16,
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  line: { color: '#F4F4F7', fontSize: 14 },
});
