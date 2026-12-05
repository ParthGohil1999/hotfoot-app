import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubEntityCard, HubHintRow, HubScreenTip, HubStatsStrip } from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { EmptyHint } from '@/components/ui/empty-hint';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { describeCron } from '@/lib/schedule/cron';
import { catchUpDueJobs, rescheduleJob, runScheduledJob } from '@/lib/schedule/runner';
import { jobAlertForRun, jobNeedsInput, jobStatusLabel } from '@/lib/schedule/outcome';
import { deleteJob, getRunningJobId, listJobs, listJobRuns, reconcileStaleJobRuns, type ScheduledJob } from '@/lib/schedule/store';

export default function JobsScreen() {
  const insets = useSafeAreaInsets();
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [lastRuns, setLastRuns] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    await reconcileStaleJobRuns();
    const rows = await listJobs();
    setJobs(rows);
    setRunningJobId(await getRunningJobId());
    const lr: Record<string, string> = {};
    for (const j of rows) {
      const runs = await listJobRuns(j.id, 1);
      lr[j.id] = runs[0] ? jobStatusLabel(runs[0].status) : '—';
    }
    setLastRuns(lr);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void catchUpDueJobs();
    }, [refresh]),
  );

  const enabled = jobs.filter((j) => j.enabled).length;

  async function runNow(job: ScheduledJob) {
    setBusy(job.id);
    try {
      const run = await runScheduledJob(job);
      await refresh();
      if (jobNeedsInput(run)) {
        router.push(`/(app)/job-detail?jobId=${job.id}` as never);
        return;
      }
      const { title, message } = jobAlertForRun(job.name, run);
      Alert.alert(title, message);
    } catch (e) {
      Alert.alert('Run failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function toggle(job: ScheduledJob) {
    const next = { ...job, enabled: !job.enabled };
    await rescheduleJob(next);
    await refresh();
  }

  async function remove(job: ScheduledJob) {
    Alert.alert('Delete schedule', `Remove "${job.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteJob(job.id);
          await refresh();
        },
      },
    ]);
  }

  return (
    <Screen>
      <SubpageHeader title="Scheduler" />
      <View style={styles.head}>
        <HubStatsStrip
          count={jobs.length}
          label="schedules"
          breakdown={
            <Text style={styles.breakdown}>
              <Text style={{ color: Colors.dark.ok }}>{enabled}</Text> on ·{' '}
              <Text style={{ color: Colors.dark.textMute }}>{jobs.length - enabled} paused</Text>
            </Text>
          }
        />
        <HubHintRow
          text="Hybrid on-device scheduling — we fire at the next slot, or catch up when you open Wingman."
          actionLabel="New schedule"
          onAction={() => router.push('/(app)/job-edit?id=new' as never)}
        />
        <HubScreenTip text="One run at a time · 5 minute timeout · tap a card for run history" />
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 88 }]}>
        {jobs.length === 0 ? (
          <EmptyHint
            title="Nothing scheduled"
            body="Automate a prompt on a cron — morning briefings, weekly digests, reminder checks."
            action={<PrimaryButton label="Create schedule" block onPress={() => router.push('/(app)/job-edit?id=new' as never)} />}
          />
        ) : (
          jobs.map((j) => (
            <View key={j.id} style={styles.stack}>
              <HubEntityCard
                icon="alarm-outline"
                iconColor="#FB923C"
                kindLabel="Schedule"
                kindColor="#FB923C"
                title={j.name}
                subtitle={j.prompt.slice(0, 120)}
                meta={`${describeCron(j.cron)} · last: ${lastRuns[j.id] ?? '—'}`}
                dimmed={!j.enabled}
                trailing={<Switch value={j.enabled} onValueChange={() => void toggle(j)} trackColor={{ true: Colors.dark.accent, false: Colors.dark.surface }} />}
                onPress={() => router.push(`/(app)/job-detail?jobId=${j.id}` as never)}
              />
              <View style={styles.actions}>
                <PressScale
                  onPress={() => void runNow(j)}
                  disabled={busy != null || (runningJobId != null && runningJobId !== j.id)}
                  containerStyle={styles.actionBtn}>
                  <Text style={styles.actionText}>
                    {busy === j.id || runningJobId === j.id ? 'Running…' : 'Run now'}
                  </Text>
                </PressScale>
                <PressScale
                  onPress={() => router.push(`/(app)/job-edit?id=${j.id}` as never)}
                  containerStyle={styles.actionBtn}>
                  <Text style={styles.actionText}>Edit</Text>
                </PressScale>
                <PressScale onPress={() => void remove(j)} containerStyle={[styles.actionBtn, styles.dangerBtn]}>
                  <Text style={[styles.actionText, styles.dangerText]}>Delete</Text>
                </PressScale>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  breakdown: { ...Type.meta, textAlign: 'right' },
  body: { paddingHorizontal: 16, gap: 12 },
  stack: { gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 4 },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    backgroundColor: Colors.dark.surface,
  },
  dangerBtn: { borderColor: 'rgba(239,68,68,0.35)' },
  actionText: { ...Type.meta, color: Colors.dark.text, fontWeight: '700' },
  dangerText: { color: Colors.dark.danger },
});
