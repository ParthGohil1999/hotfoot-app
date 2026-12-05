import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WidgetStack } from '@/components/chat/widget-stack';
import { HubEntityCard, HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { JobParamForm } from '@/components/schedule/job-param-form';
import { SubpageHeader } from '@/components/shell/headers';
import { useAppNav } from '@/components/shell/app-nav';
import { PrimaryButton } from '@/components/ui/primary-button';
import { EmptyHint } from '@/components/ui/empty-hint';
import { Screen } from '@/components/ui/screen';
import { Colors, Type } from '@/constants/theme';
import { describeCron } from '@/lib/schedule/cron';
import { jobAlertForRun, jobStatusLabel } from '@/lib/schedule/outcome';
import { parseJobPendingInput } from '@/lib/schedule/pending';
import { resumeScheduledJob } from '@/lib/schedule/runner';
import { getJob, getPendingJobRun, listJobRuns, type JobRun, type ScheduledJob } from '@/lib/schedule/store';
import { insertMessage } from '@/lib/storage/chats';
import type { WidgetAction } from '@/lib/widgets/kinds';

export default function JobDetailScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const { setConversationId } = useAppNav();
  const insets = useSafeAreaInsets();
  const [job, setJob] = useState<ScheduledJob | null>(null);
  const [runs, setRuns] = useState<JobRun[]>([]);
  const [pendingRun, setPendingRun] = useState<JobRun | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!jobId) return;
    setJob(await getJob(jobId));
    setRuns(await listJobRuns(jobId));
    setPendingRun(await getPendingJobRun(jobId));
  }, [jobId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  async function continueInChat(run: JobRun) {
    if (!job) return;
    const convId = `job-${Date.now()}`;
    const now = Date.now();
    await insertMessage({ conversationId: convId, role: 'user', content: job.prompt, createdAt: now });
    await insertMessage({
      conversationId: convId,
      role: 'assistant',
      content: run.output ?? run.error ?? '(no output)',
      createdAt: now + 1,
    });
    setConversationId(convId);
    router.push('/(app)/chat');
  }

  async function resume(input: { type: 'fields'; values: Record<string, string> } | { type: 'widget'; action: WidgetAction }) {
    if (!job || !pendingRun) return;
    setResumeBusy(true);
    try {
      const run = await resumeScheduledJob(job, pendingRun, input);
      await refresh();
      const { title, message } = jobAlertForRun(job.name, run);
      Alert.alert(title, message);
    } catch (e) {
      Alert.alert('Could not continue', e instanceof Error ? e.message : String(e));
    } finally {
      setResumeBusy(false);
    }
  }

  if (!job) {
    return (
      <Screen>
        <SubpageHeader title="Schedule" />
        <EmptyHint title="Not found" body="This schedule may have been deleted." />
      </Screen>
    );
  }

  const pending = pendingRun ? parseJobPendingInput(pendingRun.pendingInputJson) : null;
  const okRuns = runs.filter((r) => r.status === 'completed').length;

  return (
    <Screen>
      <SubpageHeader title={job.name} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        {pending && pendingRun ? (
          pending.fields.length > 0 ? (
            <JobParamForm pending={pending} busy={resumeBusy} onSubmit={(v) => void resume({ type: 'fields', values: v })} />
          ) : pending.widget ? (
            <HubFormCard>
              <Text style={styles.kicker}>Needs your input</Text>
              <Text style={styles.hint}>{pending.hint ?? 'Finish the step below to complete this schedule run.'}</Text>
              <WidgetStack
                widgets={[pending.widget]}
                onAction={(action) => void resume({ type: 'widget', action })}
              />
            </HubFormCard>
          ) : null
        ) : null}

        <HubFormCard>
          <Text style={styles.cron}>{describeCron(job.cron)}</Text>
          <Text style={styles.prompt}>{job.prompt}</Text>
          <HubHintRow
            text={`${job.toolIds.length ? `${job.toolIds.length} allowed skills` : 'All enabled skills'} · ${job.enabled ? 'Active' : 'Paused'}`}
            actionLabel="Edit"
            onAction={() => router.push(`/(app)/job-edit?id=${job.id}` as never)}
          />
        </HubFormCard>

        <HubSectionTitle title="Run history" count={runs.length} />
        {runs.length === 0 ? (
          <EmptyHint title="No runs yet" body="Runs appear here after the first fire time." />
        ) : (
          runs.map((r) => (
            <View key={r.id} style={styles.stack}>
              <HubEntityCard
                icon={
                  r.status === 'completed'
                    ? 'checkmark-circle-outline'
                    : r.status === 'needs_input'
                      ? 'help-circle-outline'
                      : 'alert-circle-outline'
                }
                iconColor={
                  r.status === 'completed' ? Colors.dark.ok : r.status === 'needs_input' ? Colors.dark.info : Colors.dark.warn
                }
                kindLabel={jobStatusLabel(r.status)}
                kindColor={
                  r.status === 'completed' ? Colors.dark.ok : r.status === 'needs_input' ? Colors.dark.info : Colors.dark.warn
                }
                title={new Date(r.startedAt).toLocaleString()}
                subtitle={r.output?.slice(0, 100) ?? r.error ?? 'No output'}
                meta={r.durationMs ? `${Math.round(r.durationMs / 1000)}s` : undefined}
                onPress={r.output ? () => void continueInChat(r) : undefined}
              />
              {r.status === 'completed' && r.output ? (
                <PrimaryButton label="Continue in chat" variant="ghost" onPress={() => void continueInChat(r)} />
              ) : null}
            </View>
          ))
        )}
        {okRuns > 0 ? (
          <Text style={styles.footer}>{okRuns} successful run{okRuns === 1 ? '' : 's'}</Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  kicker: { ...Type.meta, color: Colors.dark.info, fontWeight: '700', textTransform: 'uppercase' },
  hint: { ...Type.body, color: Colors.dark.textMute, marginBottom: 8 },
  cron: { ...Type.meta, color: '#FB923C', fontWeight: '700' },
  prompt: { ...Type.body, color: Colors.dark.text, lineHeight: 22 },
  stack: { gap: 8 },
  footer: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'center', marginTop: 8 },
});
