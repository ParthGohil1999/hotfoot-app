import { getDb } from '@/lib/storage/db';

export type ScheduledJob = {
  id: string;
  name: string;
  prompt: string;
  cron: string;
  toolIds: string[];
  enabled: boolean;
  nextRunAt: number | null;
  createdAt: number;
};

export type JobRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'timed_out' | 'needs_input';

export type JobRun = {
  id: string;
  jobId: string;
  status: JobRunStatus;
  prompt: string;
  traceJson: string | null;
  output: string | null;
  error: string | null;
  pendingInputJson: string | null;
  startedAt: number;
  finishedAt: number | null;
  durationMs: number | null;
};

function parseJob(row: {
  id: string;
  name: string;
  prompt: string;
  cron: string;
  tool_ids_json: string;
  enabled: number;
  next_run_at: number | null;
  created_at: number;
}): ScheduledJob {
  let toolIds: string[] = [];
  try {
    toolIds = JSON.parse(row.tool_ids_json) as string[];
  } catch {
    /* default */
  }
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    cron: row.cron,
    toolIds,
    enabled: row.enabled !== 0,
    nextRunAt: row.next_run_at,
    createdAt: row.created_at,
  };
}

function parseRun(row: {
  id: string;
  job_id: string;
  status: string;
  prompt: string;
  trace_json: string | null;
  output: string | null;
  error: string | null;
  started_at: number;
  finished_at: number | null;
  duration_ms: number | null;
  pending_input_json: string | null;
}): JobRun {
  return {
    id: row.id,
    jobId: row.job_id,
    status: row.status as JobRunStatus,
    prompt: row.prompt,
    traceJson: row.trace_json,
    output: row.output,
    error: row.error,
    pendingInputJson: row.pending_input_json ?? null,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms,
  };
}

export async function listJobs(): Promise<ScheduledJob[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    prompt: string;
    cron: string;
    tool_ids_json: string;
    enabled: number;
    next_run_at: number | null;
    created_at: number;
  }>('SELECT * FROM scheduled_jobs ORDER BY created_at DESC');
  return rows.map(parseJob);
}

export async function getJob(id: string): Promise<ScheduledJob | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    prompt: string;
    cron: string;
    tool_ids_json: string;
    enabled: number;
    next_run_at: number | null;
    created_at: number;
  }>('SELECT * FROM scheduled_jobs WHERE id = ?', id);
  return row ? parseJob(row) : null;
}

export async function saveJob(job: ScheduledJob): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO scheduled_jobs (id, name, prompt, cron, tool_ids_json, enabled, next_run_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       prompt = excluded.prompt,
       cron = excluded.cron,
       tool_ids_json = excluded.tool_ids_json,
       enabled = excluded.enabled,
       next_run_at = excluded.next_run_at`,
    job.id,
    job.name,
    job.prompt,
    job.cron,
    JSON.stringify(job.toolIds),
    job.enabled ? 1 : 0,
    job.nextRunAt,
    job.createdAt,
  );
}

export async function deleteJob(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM job_runs WHERE job_id = ?', id);
  await db.runAsync('DELETE FROM scheduled_jobs WHERE id = ?', id);
}

export async function listJobRuns(jobId: string, limit = 20): Promise<JobRun[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    job_id: string;
    status: string;
    prompt: string;
    trace_json: string | null;
    output: string | null;
    error: string | null;
    started_at: number;
    finished_at: number | null;
    duration_ms: number | null;
    pending_input_json: string | null;
  }>('SELECT * FROM job_runs WHERE job_id = ? ORDER BY started_at DESC LIMIT ?', jobId, limit);
  return rows.map(parseRun);
}

export async function getJobRun(id: string): Promise<JobRun | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    job_id: string;
    status: string;
    prompt: string;
    trace_json: string | null;
    output: string | null;
    error: string | null;
    started_at: number;
    finished_at: number | null;
    duration_ms: number | null;
    pending_input_json: string | null;
  }>('SELECT * FROM job_runs WHERE id = ?', id);
  return row ? parseRun(row) : null;
}

export async function getPendingJobRun(jobId: string): Promise<JobRun | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    job_id: string;
    status: string;
    prompt: string;
    trace_json: string | null;
    output: string | null;
    error: string | null;
    started_at: number;
    finished_at: number | null;
    duration_ms: number | null;
    pending_input_json: string | null;
  }>("SELECT * FROM job_runs WHERE job_id = ? AND status = 'needs_input' ORDER BY started_at DESC LIMIT 1", jobId);
  return row ? parseRun(row) : null;
}

export async function insertJobRun(run: JobRun): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO job_runs (id, job_id, status, prompt, trace_json, output, error, pending_input_json, started_at, finished_at, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    run.id,
    run.jobId,
    run.status,
    run.prompt,
    run.traceJson,
    run.output,
    run.error,
    run.pendingInputJson,
    run.startedAt,
    run.finishedAt,
    run.durationMs,
  );
}

export async function updateJobRun(id: string, patch: Partial<JobRun>): Promise<void> {
  const db = await getDb();
  const row = await getJobRun(id);
  if (!row) return;
  const next = { ...row, ...patch };
  await db.runAsync(
    `UPDATE job_runs SET status = ?, trace_json = ?, output = ?, error = ?, pending_input_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
    next.status,
    next.traceJson,
    next.output,
    next.error,
    next.pendingInputJson,
    next.finishedAt,
    next.durationMs,
    id,
  );
}

export async function getRunningJobId(): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ job_id: string }>(
    "SELECT job_id FROM job_runs WHERE status = 'running' LIMIT 1",
  );
  return row?.job_id ?? null;
}

/** Mark orphaned runs as timed out after app crash or killed process. */
export async function reconcileStaleJobRuns(staleAfterMs = 5 * 60 * 1000 + 60_000): Promise<number> {
  const db = await getDb();
  const cutoff = Date.now() - staleAfterMs;
  const stale = await db.getAllAsync<{ id: string; started_at: number }>(
    "SELECT id, started_at FROM job_runs WHERE status = 'running' AND started_at < ?",
    cutoff,
  );
  const now = Date.now();
  for (const row of stale) {
    await updateJobRun(row.id, {
      status: 'timed_out',
      error: 'Run interrupted (app closed or timed out).',
      finishedAt: now,
      durationMs: now - row.started_at,
    });
  }
  return stale.length;
}

export async function listDueJobs(now = Date.now()): Promise<ScheduledJob[]> {
  const jobs = await listJobs();
  return jobs.filter((j) => j.enabled && j.nextRunAt != null && j.nextRunAt <= now);
}
