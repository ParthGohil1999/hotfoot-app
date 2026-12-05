import type { JobRun } from '@/lib/schedule/store';

/** Agent replied but the job still needs chat UI (params, widgets, sign-in). */
export function isJobSoftFailure(output: string): boolean {
  const t = output.trim().toLowerCase();
  if (!t) return true;
  return (
    /\bneeds a value\b/.test(t) ||
    /\bopen scheduler\b/.test(t) ||
    /\bfinish this step\b/.test(t) ||
    /\bneeds a model\b/.test(t) ||
    /\bsign in\b/.test(t) ||
    /\bpick an option\b/.test(t) ||
    /\btap send\b/.test(t) ||
    /\bedit it below\b/.test(t) ||
    /\bi don't have that information\b/.test(t) ||
    /\bi don’t have that information\b/.test(t) ||
    /\bneeds the internet\b/.test(t) ||
    /\bcould not complete\b/.test(t) ||
    /\btry again\b/.test(t)
  );
}

export function jobNeedsInput(run: JobRun): boolean {
  return run.status === 'needs_input';
}

export function jobSucceeded(run: JobRun): boolean {
  return run.status === 'completed' && !isJobSoftFailure(run.output ?? '');
}

export function jobAlertForRun(jobName: string, run: JobRun): { title: string; message: string } {
  if (jobNeedsInput(run)) {
    return {
      title: 'Needs your input',
      message: `"${jobName}" is waiting for a value. Open the schedule and fill it in to finish.`,
    };
  }
  if (jobSucceeded(run)) {
    const preview = (run.output ?? '').trim().slice(0, 160);
    return {
      title: 'Done',
      message: preview ? `"${jobName}" finished:\n\n${preview}` : `"${jobName}" finished.`,
    };
  }
  if (run.status === 'timed_out') {
    return { title: 'Timed out', message: `"${jobName}" ran over 5 minutes and stopped.` };
  }
  const incomplete =
    run.status === 'failed' || (run.status === 'completed' && isJobSoftFailure(run.output ?? ''));
  const detail = run.error ?? run.output ?? run.status;
  return {
    title: incomplete ? 'Job incomplete' : 'Job issue',
    message: `"${jobName}": ${detail}`.slice(0, 320),
  };
}

export function jobNotificationBody(run: JobRun): string {
  if (jobNeedsInput(run)) {
    return 'Tap to enter a value and finish this run.';
  }
  if (jobSucceeded(run)) {
    return (run.output ?? 'Finished.').trim().slice(0, 100);
  }
  if (run.error?.trim()) return run.error.trim().slice(0, 100);
  if (run.output?.trim()) return run.output.trim().slice(0, 100);
  return run.status === 'timed_out' ? 'Timed out.' : 'Did not finish.';
}

export function jobStatusLabel(status: string): string {
  if (status === 'needs_input') return 'needs value';
  return status;
}
