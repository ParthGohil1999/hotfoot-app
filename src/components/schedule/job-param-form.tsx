import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { HubFormCard, HubFieldLabel } from '@/components/hub';
import { Field } from '@/components/ui/field';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Colors, Radius, Type } from '@/constants/theme';
import type { JobPendingField, JobPendingInput } from '@/lib/schedule/pending';

export function JobParamForm({
  pending,
  busy,
  onSubmit,
}: {
  pending: JobPendingInput;
  busy?: boolean;
  onSubmit: (values: Record<string, string>) => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>(() => ({ ...pending.partialArgs }));

  function setField(name: string, value: string) {
    setVals((prev) => ({ ...prev, [name]: value }));
  }

  function submit() {
    const out: Record<string, string> = { ...pending.partialArgs };
    for (const f of pending.fields) {
      const v = vals[f.name]?.trim();
      if (v) out[f.name] = v;
    }
    onSubmit(out);
  }

  const ready = pending.fields.every((f) => {
    if (f.required === false) return true;
    const v = vals[f.name]?.trim() || pending.partialArgs[f.name]?.trim();
    return Boolean(v);
  });

  return (
    <HubFormCard>
      <Text style={styles.kicker}>Needs your input</Text>
      <Text style={styles.hint}>
        {pending.hint ??
          `${pending.toolName.replace(/_/g, ' ')} needs ${pending.fields.length === 1 ? 'a value' : 'values'} before this schedule can finish.`}
      </Text>
      {pending.fields.map((f) => (
        <FieldBlock
          key={f.name}
          field={f}
          value={vals[f.name] ?? pending.partialArgs[f.name] ?? ''}
          onChange={(v) => setField(f.name, v)}
        />
      ))}
      <PrimaryButton
        label={busy ? 'Running…' : (pending.actionLabel ?? 'Continue')}
        block
        disabled={!ready || busy}
        busy={busy}
        onPress={submit}
      />
    </HubFormCard>
  );
}

function FieldBlock({
  field,
  value,
  onChange,
}: {
  field: JobPendingField;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.field}>
      <HubFieldLabel label={field.title} />
      {field.description ? <Text style={styles.desc}>{field.description}</Text> : null}
      {field.options.length ? (
        <View style={styles.opts}>
          {field.options.map((o) => (
            <PressScale key={o.label} onPress={() => onChange(o.value)}>
              <View style={[styles.opt, value === o.value && styles.optOn]}>
                <Text style={styles.optText}>{o.label}</Text>
              </View>
            </PressScale>
          ))}
        </View>
      ) : null}
      {field.allowCustom !== false ? (
        <Field
          value={value}
          onChangeText={onChange}
          placeholder={`Type ${field.name}…`}
          autoCapitalize={field.multiline ? 'sentences' : 'none'}
          autoCorrect={Boolean(field.multiline)}
          multiline={field.multiline}
          numberOfLines={field.multiline ? 6 : 1}
          textAlignVertical={field.multiline ? 'top' : 'auto'}
          style={field.multiline ? styles.multiline : undefined}
          keyboardType={/id|num|count|limit|page/i.test(field.name) ? 'numeric' : 'default'}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  kicker: { ...Type.meta, color: Colors.dark.info, fontWeight: '700', textTransform: 'uppercase' },
  hint: { ...Type.body, color: Colors.dark.textMute, marginBottom: 8 },
  field: { gap: 8, marginTop: 8 },
  desc: { ...Type.meta, color: Colors.dark.textMute },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    backgroundColor: Colors.dark.surface,
  },
  optOn: { borderColor: Colors.dark.info, backgroundColor: 'rgba(96,165,250,0.12)' },
  optText: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  multiline: { minHeight: 120, paddingTop: 14 },
});
