import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import type { JobRun, ScheduledJob } from '@/lib/schedule/store';
import { jobNeedsInput, jobNotificationBody, jobSucceeded } from '@/lib/schedule/outcome';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

function notifId(jobId: string): string {
  return `job-${jobId}`;
}

export async function scheduleJobNotification(job: ScheduledJob): Promise<void> {
  if (Platform.OS === 'web' || !job.nextRunAt) return;
  const ok = await ensureNotificationPermissions();
  if (!ok) return;
  await cancelJobNotification(job.id);
  const trigger = new Date(job.nextRunAt);
  if (trigger.getTime() <= Date.now()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: notifId(job.id),
    content: {
      title: `Job: ${job.name}`,
      body: 'Tap to open Wingman and run this scheduled job.',
      data: { jobId: job.id, type: 'scheduled_job' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: trigger },
  });
}

export async function cancelJobNotification(jobId: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(notifId(jobId));
  } catch {
    /* ignore */
  }
}

export async function notifyJobComplete(job: ScheduledJob, run: JobRun): Promise<void> {
  if (Platform.OS === 'web') return;
  const permitted = await ensureNotificationPermissions();
  if (!permitted) return;
  const succeeded = jobSucceeded(run);
  const needsInput = jobNeedsInput(run);
  const preview = jobNotificationBody(run);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: succeeded ? `Done: ${job.name}` : needsInput ? `Needs input: ${job.name}` : `Job: ${job.name}`,
      body: preview,
      data: { jobId: job.id, runId: run.id, type: 'job_complete', ok: succeeded, needsInput },
    },
    trigger: null,
  });
}

export function parseJobNotification(data: Record<string, unknown> | undefined): { jobId?: string; runId?: string } {
  if (!data) return {};
  return {
    jobId: typeof data.jobId === 'string' ? data.jobId : undefined,
    runId: typeof data.runId === 'string' ? data.runId : undefined,
  };
}
