import Clipboard from '@react-native-clipboard/clipboard';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { TerminalData } from '@/lib/widgets/kinds';

export function TerminalWidget({ data }: { data: TerminalData }) {
  return (
    <WidgetChrome kicker="Terminal" title={data.cwd}>
      <Text style={styles.cmd}>$ {data.command}</Text>
      {data.stdout ? (
        <View style={styles.out}>
          <Text style={styles.mono}>{data.stdout}</Text>
        </View>
      ) : null}
      {typeof data.exitCode === 'number' ? (
        <Text style={styles.meta}>exit {data.exitCode}</Text>
      ) : null}
      <PressScale
        onPress={() => {
          Clipboard.setString(data.command);
          impact('light');
        }}>
        <Text style={styles.copy}>Copy command</Text>
      </PressScale>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  cmd: { ...Type.mono, color: Colors.dark.ok, fontFamily: 'ui-monospace' },
  out: {
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  mono: { ...Type.mono, color: Colors.dark.textMute, fontFamily: 'ui-monospace' },
  meta: { ...Type.meta, color: Colors.dark.textMute },
  copy: { ...Type.meta, color: Colors.dark.info, fontWeight: '600' },
});
