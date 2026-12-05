import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Type } from '@/constants/theme';
import type { LinkPreviewData } from '@/lib/widgets/kinds';

export function LinkPreviewWidget({ data }: { data: LinkPreviewData }) {
  return (
    <WidgetChrome kicker="Link">
      <PressScale onPress={() => void WebBrowser.openBrowserAsync(data.href)}>
        <View style={styles.body}>
          <Text style={styles.domain}>{data.domain ?? data.href}</Text>
          <Text style={styles.title}>{data.title || data.href}</Text>
          {data.description ? (
            <Text style={styles.desc} numberOfLines={3}>
              {data.description}
            </Text>
          ) : null}
        </View>
      </PressScale>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  body: { gap: 4 },
  domain: { ...Type.kicker, color: Colors.dark.textMute },
  title: { ...Type.title, color: Colors.dark.text },
  desc: { ...Type.meta, color: Colors.dark.textMute },
});
