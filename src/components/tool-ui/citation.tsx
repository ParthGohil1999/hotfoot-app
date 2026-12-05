import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { Fold } from '@/components/tool-ui/chrome';
import { Favicon, FaviconStack, hostOf } from '@/components/tool-ui/favicon';
import { Colors, Type } from '@/constants/theme';
import type { CitationData } from '@/lib/widgets/kinds';

export function CitationWidget({ data }: { data: CitationData }) {
  const items = data.items.slice(0, 6);
  if (!items.length) return null;
  const n = items.length;
  return (
    <Fold
      label={n === 1 ? '1 source' : `${n} sources`}
      leading={<FaviconStack items={items} />}
      chevron={false}
      bordered={false}>
      <View style={styles.list}>
        {items.map((c, i) => {
          const host = hostOf(c.domain, c.href);
          return (
            <PressScale key={c.id} onPress={() => void WebBrowser.openBrowserAsync(c.href)}>
              <View style={styles.row}>
                <View style={styles.idxWrap}>
                  <Text style={styles.idx}>{String(i + 1).padStart(2, '0')}</Text>
                </View>
                <Favicon domain={c.domain} href={c.href} size={28} />
                <View style={styles.copy}>
                  <Text style={styles.domain} numberOfLines={1}>
                    {host.toUpperCase()}
                  </Text>
                  <Text style={styles.title} numberOfLines={2}>
                    {c.title}
                  </Text>
                </View>
              </View>
            </PressScale>
          );
        })}
      </View>
    </Fold>
  );
}

const styles = StyleSheet.create({
  list: { gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  idxWrap: { width: 22, alignItems: 'flex-start' },
  idx: { ...Type.kicker, color: Colors.dark.info, letterSpacing: 0.4 },
  copy: { flex: 1, gap: 2 },
  domain: { ...Type.kicker, color: Colors.dark.textMute, fontSize: 10 },
  title: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
});
