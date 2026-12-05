import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { Fold } from '@/components/tool-ui/chrome';
import { Favicon } from '@/components/tool-ui/favicon';
import { Colors, Radius, Type } from '@/constants/theme';
import type { ItemCarouselData } from '@/lib/widgets/kinds';

export function ItemCarouselWidget({ data }: { data: ItemCarouselData }) {
  const items = data.items.filter((it) => it.image || it.href);
  if (!items.length) return null;
  return (
    <Fold
      label={data.title || 'Results'}
      hint={`${items.length} page${items.length === 1 ? '' : 's'}`}
      defaultOpen={false}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((item) => (
          <PressScale
            key={item.id}
            onPress={() => {
              if (item.href) void WebBrowser.openBrowserAsync(item.href);
            }}>
            <View style={styles.card}>
              {item.image ? (
                <Image source={{ uri: item.image }} style={styles.img} contentFit="cover" />
              ) : (
                <View style={styles.ph}>
                  <Favicon href={item.href} size={28} />
                </View>
              )}
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              {item.subtitle ? (
                <Text style={styles.sub} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              ) : null}
            </View>
          </PressScale>
        ))}
      </ScrollView>
    </Fold>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingVertical: 2, paddingHorizontal: 2 },
  card: {
    width: 176,
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: Radius.card,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  img: { width: '100%', height: 96, borderRadius: 12, backgroundColor: Colors.dark.surfaceHover },
  ph: {
    width: '100%',
    height: 64,
    borderRadius: 12,
    backgroundColor: Colors.dark.infoDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  sub: { ...Type.meta, color: Colors.dark.textMute },
});
