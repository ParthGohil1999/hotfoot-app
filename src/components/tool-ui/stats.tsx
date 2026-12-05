import { StyleSheet, Text } from 'react-native';

import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Type } from '@/constants/theme';
import type { StatsData } from '@/lib/widgets/kinds';

export function StatsWidget({ data }: { data: StatsData }) {
  return (
    <WidgetChrome kicker={data.label}>
      <Text style={styles.value}>{data.value}</Text>
      {data.hint ? <Text style={styles.hint}>{data.hint}</Text> : null}
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  value: { fontSize: 32, fontWeight: '600', color: Colors.dark.text, letterSpacing: -0.6 },
  hint: { ...Type.meta, color: Colors.dark.textMute },
});
