import { StyleSheet, Text, View } from 'react-native';

import { Field } from '@/components/ui/field';
import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';

/** One required input: option chips plus a custom text box. */
export function ParamPickCard({
  title,
  description,
  choices,
  value,
  onChange,
}: {
  title: string;
  description?: string;
  choices?: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const name = title.trim().toLowerCase();
  const opts = (choices ?? []).filter((c) => c.trim() && c.trim().toLowerCase() !== name);
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.desc}>{description}</Text> : null}
      {opts.length ? (
        <View style={styles.opts}>
          {opts.map((c) => {
            const on = value === c;
            return (
              <PressScale key={c} onPress={() => onChange(c)} containerStyle={[styles.opt, on && styles.optOn]}>
                <Text style={[styles.optText, on && styles.optTextOn]}>{c}</Text>
              </PressScale>
            );
          })}
        </View>
      ) : null}
      <Field
        placeholder="Or type your own…"
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 12,
    borderRadius: Radius.card,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  title: { ...Type.title, color: Colors.dark.text },
  desc: { ...Type.meta, color: Colors.dark.textMute },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: {
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: 12,
    backgroundColor: Colors.dark.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  optOn: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.ring },
  optText: { ...Type.meta, color: Colors.dark.textMute },
  optTextOn: { color: Colors.dark.text, fontWeight: '600' },
});
