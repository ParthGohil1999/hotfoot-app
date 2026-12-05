import { describe, expect, it } from 'vitest';

import { isJobSoftFailure, jobAlertForRun, jobSucceeded } from '@/lib/schedule/outcome';
import type { JobRun } from '@/lib/schedule/store';

function run(partial: Partial<JobRun>): JobRun {
  return {
    id: 'r1',
    jobId: 'j1',
    status: 'completed',
    prompt: 'test',
    traceJson: null,
    output: '',
    error: null,
    pendingInputJson: null,
    startedAt: 0,
    finishedAt: 1,
    durationMs: 1,
    ...partial,
  };
}

describe('isJobSoftFailure', () => {
  it('detects needs-a-value replies', () => {
    expect(isJobSoftFailure('This needs a value. Pick an option, or type your own.')).toBe(true);
  });

  it('accepts normal completions', () => {
    expect(isJobSoftFailure('Subject: Hello\n\nHi team,\n\nThanks')).toBe(false);
  });

  it('detects needs internet', () => {
    expect(isJobSoftFailure('This job needs the internet. Connect and run again.')).toBe(true);
  });
});

describe('jobAlertForRun', () => {
  it('shows incomplete when soft failure', () => {
    const alert = jobAlertForRun('Draft mail', run({ output: 'This needs a value.' }));
    expect(alert.title).toBe('Job incomplete');
    expect(jobSucceeded(run({ output: 'This needs a value.' }))).toBe(false);
  });

  it('shows done for real output', () => {
    const alert = jobAlertForRun('Draft mail', run({ output: 'Subject: Hi\n\nBody' }));
    expect(alert.title).toBe('Done');
  });

  it('shows needs input when run is waiting', () => {
    const alert = jobAlertForRun('Todo sync', run({ status: 'needs_input', output: 'todo needs a value' }));
    expect(alert.title).toBe('Needs your input');
  });
});
