import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Radius, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { QuestionFlowData, WidgetAction } from '@/lib/widgets/kinds';

export function QuestionFlowWidget({
  data,
  id,
  onAction,
}: {
  data: QuestionFlowData;
  id: string;
  onAction?: (a: WidgetAction) => void;
}) {
  if (data.choice) {
    return (
      <WidgetChrome kicker="Complete" title={data.choice.title}>
        {data.choice.summary.map((s) => (
          <Text key={s.label} style={styles.meta}>
            {s.label}: {s.value}
          </Text>
        ))}
      </WidgetChrome>
    );
  }
  return (
    <WidgetChrome kicker="Choose" title={data.title}>
      {data.description ? <Text style={styles.meta}>{data.description}</Text> : null}
      <View style={styles.opts}>
        {data.options.map((o) => (
          <PressScale
            key={o.id}
            onPress={() => {
              impact('light');
              onAction?.({ kind: 'questionFlow', id, action: 'select', extra: { optionId: o.id, label: o.label } });
            }}>
            <View style={styles.opt}>
              <Text style={styles.label}>{o.label}</Text>
              {o.description ? <Text style={styles.meta}>{o.description}</Text> : null}
            </View>
          </PressScale>
        ))}
      </View>
    </WidgetChrome>
  );
}

const styles = StyleSheet.create({
  opts: { gap: 8 },
  opt: {
    backgroundColor: Colors.dark.surfaceHover,
    borderRadius: Radius.card,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  label: { ...Type.body, color: Colors.dark.text, fontWeight: '600' },
  meta: { ...Type.meta, color: Colors.dark.textMute },
});
