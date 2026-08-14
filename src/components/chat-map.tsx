import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

export type MapPlace = { latitude: number; longitude: number; title: string };

export function ChatMap({ places }: { places: MapPlace[] }) {
  const first = places[0];
  if (!first) return null;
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
  box: { height: 180, borderRadius: 16, overflow: 'hidden', marginVertical: 8 },
});
