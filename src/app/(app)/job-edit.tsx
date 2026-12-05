import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HubFieldLabel, HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { HeaderTextButton, SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { listCatalogSkills, type CatalogSkill } from '@/lib/skills/catalog';
import { presetToCron, type CronPreset } from '@/lib/schedule/cron';
import { rescheduleJob } from '@/lib/schedule/runner';
import { getJob, saveJob, type ScheduledJob } from '@/lib/schedule/store';

function emptyJob(): ScheduledJob {
  return {
    id: `job-${Date.now()}`,
    name: '',
    prompt: '',
    cron: presetToCron('daily', { hour: 9, minute: 0 }),
    toolIds: [],
    enabled: true,
    nextRunAt: null,
    createdAt: Date.now(),
  };
}

const PRESETS: { id: CronPreset; label: string }[] = [
  { id: 'hourly', label: 'Hourly' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekdays', label: 'Weekdays' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'custom', label: 'Custom' },
];

export default function JobEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<ScheduledJob>(emptyJob());
  const [preset, setPreset] = useState<CronPreset>('daily');
  const [hour, setHour] = useState('9');
  const [minute, setMinute] = useState('0');
  const [customCron, setCustomCron] = useState('0 9 * * *');
  const [skills, setSkills] = useState<CatalogSkill[]>([]);

  useEffect(() => {
    void listCatalogSkills().then(setSkills);
  }, []);

  useEffect(() => {
    if (!id || id === 'new') return;
    void getJob(id).then((row) => {
      if (row) setJob(row);
    });
  }, [id]);

  function toggleSkill(key: string) {
    setJob((j) => {
      const has = j.toolIds.includes(key);
      return { ...j, toolIds: has ? j.toolIds.filter((x) => x !== key) : [...j.toolIds, key] };
    });
  }

  async function onSave() {
    if (!job.name.trim() || !job.prompt.trim()) {
      Alert.alert('Missing fields', 'Name and prompt are required.');
      return;
    }
    const cron =
      preset === 'custom' ? customCron.trim() : presetToCron(preset, { hour: Number(hour), minute: Number(minute) });
    const next = { ...job, cron, id: job.id || `job-${Date.now()}` };
    await saveJob(next);
    await rescheduleJob(next);
    router.back();
  }

  return (
    <Screen>
      <SubpageHeader title={job.name || 'New schedule'} trailing={<HeaderTextButton label="Save" onPress={() => void onSave()} />} />
      <ScrollView contentContainerStyle={styles.body}>
        <HubFormCard>
          <HubFieldLabel label="Name" />
          <Field value={job.name} onChangeText={(name) => setJob((j) => ({ ...j, name }))} placeholder="Morning briefing" />
          <HubFieldLabel label="Prompt" />
          <Field
            value={job.prompt}
            onChangeText={(prompt) => setJob((j) => ({ ...j, prompt }))}
            placeholder="Self-contained instruction for the agent"
            multiline
          />
          <HubHintRow text="Write the prompt as if you're talking to Wingman — it runs unattended." />
        </HubFormCard>

        <HubSectionTitle title="Schedule" />
        <View style={styles.pills}>
          {PRESETS.map((p) => (
            <PressScale
              key={p.id}
              onPress={() => setPreset(p.id)}
              containerStyle={[styles.pill, preset === p.id && styles.pillOn]}>
              <Text style={[styles.pillText, preset === p.id && styles.pillTextOn]}>{p.label}</Text>
            </PressScale>
          ))}
        </View>
        {preset !== 'custom' && preset !== 'hourly' ? (
          <HubFormCard>
            <View style={styles.timeRow}>
              <View style={{ flex: 1 }}>
                <HubFieldLabel label="Hour" />
                <Field value={hour} onChangeText={setHour} keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <HubFieldLabel label="Minute" />
                <Field value={minute} onChangeText={setMinute} keyboardType="number-pad" />
              </View>
            </View>
          </HubFormCard>
        ) : null}
        {preset === 'custom' ? (
          <HubFormCard>
            <HubFieldLabel label="Cron (5-field)" />
            <Field value={customCron} onChangeText={setCustomCron} autoCapitalize="none" placeholder="0 9 * * *" />
          </HubFormCard>
        ) : null}

        <HubSectionTitle title="Allowed skills" />
        <HubHintRow text="Empty = all enabled capabilities. Tap to restrict." />
        <View style={styles.skills}>
          {skills.map((s) => {
            const on = job.toolIds.includes(s.catalogKey);
            const tint = s.source === 'flow' ? '#C084FC' : s.source === 'mcp' ? '#4ADE80' : '#60A5FA';
            return (
              <PressScale
                key={s.catalogKey}
                onPress={() => toggleSkill(s.catalogKey)}
                containerStyle={[styles.skillChip, on && { borderColor: tint, backgroundColor: `${tint}18` }]}>
                <Text style={[styles.skillText, on && { color: Colors.dark.text, fontWeight: '700' }]}>
                  {on ? '✓ ' : ''}
                  {s.name.replace(/_/g, ' ')}
                </Text>
              </PressScale>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12, paddingBottom: 40 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  pillOn: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.accent },
  pillText: { ...Type.meta, color: Colors.dark.textMute, fontWeight: '600' },
  pillTextOn: { color: Colors.dark.text, fontWeight: '700' },
  timeRow: { flexDirection: 'row', gap: 12 },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  skillText: { ...Type.meta, color: Colors.dark.textMute },
});
