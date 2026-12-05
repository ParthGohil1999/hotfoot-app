import Clipboard from '@react-native-clipboard/clipboard';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { CodeBlockData } from '@/lib/widgets/kinds';

export function CodeBlockWidget({ data }: { data: CodeBlockData }) {
  return (
    <WidgetChrome kicker={data.language || 'Code'} title={data.filename}>
      <Scrollish code={data.code} />
      <PressScale
        onPress={() => {
          Clipboard.setString(data.code);
          impact('light');
        }}>
        <Text style={styles.copy}>Copy</Text>
      </PressScale>
    </WidgetChrome>
  );
}

function Scrollish({ code }: { code: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.code} selectable>
        {code}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: Colors.dark.bgRaised,
    borderRadius: 12,
    padding: 12,
    maxHeight: 280,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  code: { ...Type.mono, color: Colors.dark.text, fontFamily: 'ui-monospace' },
  copy: { ...Type.meta, color: Colors.dark.info, fontWeight: '600' },
});
