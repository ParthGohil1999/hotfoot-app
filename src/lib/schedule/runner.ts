import { runAgentLoop } from '@/lib/agent/loop';
import { nextCronRun } from '@/lib/schedule/cron';
import { soleAllowedFlowId } from '@/lib/schedule/force-flow';
import { parseJobPendingInput } from '@/lib/schedule/pending';
import { resumePendingInput, type JobResumeInput } from '@/lib/schedule/resume';
import {
  getRunningJobId,
  getJobRun,
  getJob,
  insertJobRun,
  reconcileStaleJobRuns,
  type JobRun,
  type ScheduledJob,
  saveJob,
  updateJobRun,
} from '@/lib/schedule/store';
import { cancelJobNotification, notifyJobComplete, scheduleJobNotification } from '@/lib/schedule/notifications';
import { isJobSoftFailure } from '@/lib/schedule/outcome';

const JOB_TIMEOUT_MS = 5 * 60 * 1000;
let running = false;

async function ensureRunnerIdle(): Promise<void> {
  await reconcileStaleJobRuns(JOB_TIMEOUT_MS + 60_000);
  if (running) {
    const active = await getRunningJobId();
    if (!active) running = false;
  }
}

async function runningJobError(requestedId: string): Promise<Error> {
  const active = await getRunningJobId();
  if (active && active !== requestedId) {
    const other = await getJob(active);
    const label = other?.name ? `"${other.name}"` : 'another schedule';
    return new Error(`${label} is already running. Wait for it to finish, or turn it off.`);
  }
  return new Error('Another job is already running.');
}

export async function rescheduleJob(job: ScheduledJob): Promise<ScheduledJob> {
  const next = nextCronRun(new Date(), job.cron);
  const updated = { ...job, nextRunAt: next?.getTime() ?? null };
  await saveJob(updated);
  if (updated.enabled && updated.nextRunAt) {
    await scheduleJobNotification(updated).catch(() => {});
  } else {
    await cancelJobNotification(updated.id).catch(() => {});
  }
  return updated;
}

export async function runScheduledJob(
  job: ScheduledJob,
  opts?: { catchUp?: boolean },
): Promise<JobRun> {
  await ensureRunnerIdle();
  if (running) throw await runningJobError(job.id);
  const active = await getRunningJobId();
  if (active && active !== job.id) throw await runningJobError(job.id);

  running = true;
  const startedAt = Date.now();
  const runId = `run-${job.id}-${startedAt}`;
  const run: JobRun = {
    id: runId,
    jobId: job.id,
    status: 'running',
    prompt: job.prompt,
    traceJson: null,
    output: null,
    error: null,
    pendingInputJson: null,
    startedAt,
    finishedAt: null,
    durationMs: null,
  };
  await insertJobRun(run);

  const allowedSkillKeys = job.toolIds.length ? new Set(job.toolIds) : undefined;
  const forceFlowId = soleAllowedFlowId(job.toolIds);
  const trace: { type: string; detail?: string }[] = [];
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
  }, JOB_TIMEOUT_MS);

  try {
    const result = await runAgentLoop({
      messages: [{ role: 'user', content: job.prompt }],
      allowedSkillKeys,
      forceFlowId,
      unattended: true,
      onEvent: (e) => {
        if (timedOut) return;
        if (e.type === 'tool') trace.push({ type: 'tool', detail: `${e.name}: ${e.summary ?? e.output.slice(0, 80)}` });
        if (e.type === 'think') trace.push({ type: 'think', detail: e.title });
        if (e.type === 'status') trace.push({ type: 'status', detail: e.state });
      },
    });
    clearTimeout(timer);
    const output = result.text;
    if (timedOut) {
      await updateJobRun(runId, {
        status: 'timed_out',
        error: 'Job timed out after 5 minutes.',
        finishedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        traceJson: JSON.stringify(trace),
      });
    } else if (result.pendingInput) {
      await updateJobRun(runId, {
        status: 'needs_input',
        output,
        pendingInputJson: JSON.stringify(result.pendingInput),
        finishedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        traceJson: JSON.stringify(trace),
      });
    } else if (isJobSoftFailure(output)) {
      await updateJobRun(runId, {
        status: 'failed',
        output,
        error: 'Needs chat input — open the schedule and provide the missing value.',
        finishedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        traceJson: JSON.stringify(trace),
      });
    } else {
      await updateJobRun(runId, {
        status: 'completed',
        output,
        finishedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        traceJson: JSON.stringify(trace),
      });
    }
  } catch (e) {
    clearTimeout(timer);
    const msg = e instanceof Error ? e.message : String(e);
    await updateJobRun(runId, {
      status: 'failed',
      error: msg,
      finishedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      traceJson: JSON.stringify(trace),
    });
  } finally {
    running = false;
    await rescheduleJob(job);
    const finalRun = await getJobRun(runId);
    if (finalRun) await notifyJobComplete(job, finalRun).catch(() => {});
    return (await getJobRun(runId))!;
  }
}

/** Resume a run that is waiting for tool parameter values. */
export async function resumeScheduledJob(
  job: ScheduledJob,
  run: JobRun,
  input: JobResumeInput,
): Promise<JobRun> {
  const pending = parseJobPendingInput(run.pendingInputJson);
  if (!pending || run.status !== 'needs_input') {
    throw new Error('This run is not waiting for input.');
  }

  await ensureRunnerIdle();
  if (running) throw await runningJobError(job.id);
  running = true;

  try {
    const result = await resumePendingInput(pending, input);
    await updateJobRun(run.id, {
      status: result.ok ? 'completed' : 'failed',
      output: result.ok ? result.output : null,
      error: result.ok ? null : (result.error ?? result.output),
      pendingInputJson: null,
      finishedAt: Date.now(),
      durationMs: Date.now() - run.startedAt,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await updateJobRun(run.id, {
      status: 'failed',
      error: msg,
      pendingInputJson: null,
      finishedAt: Date.now(),
      durationMs: Date.now() - run.startedAt,
    });
  } finally {
    running = false;
    await rescheduleJob(job);
    const finalRun = await getJobRun(run.id);
    if (finalRun) await notifyJobComplete(job, finalRun).catch(() => {});
    return (await getJobRun(run.id))!;
  }
}

/** Run at most one due job when the app opens. Missed windows collapse to one run. */
export async function catchUpDueJobs(): Promise<void> {
  await ensureRunnerIdle();
  const { listDueJobs } = await import('@/lib/schedule/store');
  const due = await listDueJobs();
  if (!due.length || running) return;
  await runScheduledJob(due[0], { catchUp: true }).catch(() => {});
}
