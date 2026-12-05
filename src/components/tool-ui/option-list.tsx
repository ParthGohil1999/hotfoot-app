import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Field } from '@/components/ui/field';
import { PressScale } from '@/components/ui/press-scale';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import { Colors, Radius, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { OptionListData, WidgetAction } from '@/lib/widgets/kinds';

export function OptionListWidget({
  data,
  id,
  onAction,
}: {
  data: OptionListData;
  id: string;
  onAction?: (a: WidgetAction) => void;
}) {
  const [custom, setCustom] = useState('');
  const choices = data.options.filter((o) => {
    const label = (o.label ?? '').trim();
    const param = (data.param ?? '').trim().toLowerCase();
    if (!label) return false;
    if (param && label.toLowerCase() === param) return false;
    return true;
  });

  function pick(label: string, value: string) {
    impact('light');
    onAction?.({ kind: 'optionList', id, action: 'select', extra: { label, value } });
  }

  if (data.choice) {
    return (
      <WidgetChrome kicker="Chose" title={data.title}>
        {data.description ? <Text style={styles.desc}>{data.description}</Text> : null}
        <Text style={styles.meta}>{data.choice}</Text>
      </WidgetChrome>
    );
  }
  return (
    <WidgetChrome kicker="Needs a value" title={data.title}>
      {data.description ? <Text style={styles.desc}>{data.description}</Text> : null}
      <View style={styles.opts}>
        {choices.map((o) => (
          <PressScale key={o.id} onPress={() => pick(o.label, o.value ?? o.label)}>
            <View style={styles.opt}>
              <Text style={styles.label}>{o.label}</Text>
            </View>
          </PressScale>
        ))}
        <View style={styles.custom}>
          <Field
            placeholder={choices.length ? 'Or type your own…' : `Type ${data.param || 'a value'}…`}
            value={custom}
            onChangeText={setCustom}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            keyboardType={/id|num|count|limit|page/i.test(data.param ?? '') ? 'numeric' : 'default'}
            onSubmitEditing={() => {
              const t = custom.trim();
              if (t) pick(t, t);
            }}
          />
          {custom.trim() ? (
            <PressScale onPress={() => pick(custom.trim(), custom.trim())} containerStyle={styles.use}>
              <Text style={styles.useText}>Use this</Text>
            </PressScale>
          ) : null}
        </View>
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
  label: { ...Type.body, color: Colors.dark.text },
  desc: { ...Type.body, color: Colors.dark.textMute },
  meta: { ...Type.meta, color: Colors.dark.textMute },
  custom: { gap: 8, marginTop: 4 },
  use: {
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.info,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useText: { ...Type.meta, color: '#FFFFFF', fontWeight: '700' },
});
