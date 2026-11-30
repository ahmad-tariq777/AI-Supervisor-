import { useCallback, useEffect, useRef, useState } from 'react';
import { getAiJob } from '../api/aiJobsApi.js';
import usePolling from './usePolling.js';

export const AI_JOB_STATE = Object.freeze({
  IDLE: 'idle',
  STARTING: 'starting',
  QUEUED: 'queued',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed'
});

const FINISHED = new Set([AI_JOB_STATE.SUCCEEDED, AI_JOB_STATE.FAILED]);
const BUSY = new Set([AI_JOB_STATE.STARTING, AI_JOB_STATE.QUEUED, AI_JOB_STATE.RUNNING]);

function extractJobId(response) {
  const id = response?.job?.id ?? response?.jobId ?? response?.id;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

export default function useAiJob({
  onSucceeded,
  onFailed,
  intervalMs = 1500,
  maxIntervalMs = 5000
} = {}) {
  const [jobId, setJobId] = useState(null);
  const [runId, setRunId] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);
  const starterRef = useRef(null);
  const reportedRef = useRef(null);
  const onSucceededRef = useRef(onSucceeded);
  const onFailedRef = useRef(onFailed);
  onSucceededRef.current = onSucceeded;
  onFailedRef.current = onFailed;

  const fetchJob = useCallback(
    async (signal) => {
      const data = await getAiJob(jobId, signal);
      return data.job;
    },
    [jobId]
  );

  const polled = usePolling(fetchJob, {
    enabled: jobId !== null,
    intervalMs,
    maxIntervalMs,
    isDone: (job) => FINISHED.has(job?.status),
    resetKey: runId
  });

  const job = polled.data;
  const gaveUp = jobId !== null && !polled.polling && polled.error !== null && !job;

  let status = AI_JOB_STATE.IDLE;
  if (starting) status = AI_JOB_STATE.STARTING;
  else if (jobId !== null) {
    status = gaveUp ? AI_JOB_STATE.FAILED : (job?.status ?? AI_JOB_STATE.QUEUED);
  }

  let error = startError;
  if (!error && status === AI_JOB_STATE.FAILED) error = job?.error ?? polled.error;
  const connectionProblem = polled.polling && polled.error !== null;

  useEffect(() => {
    if (jobId === null || !FINISHED.has(job?.status)) return;
    const key = `${jobId}:${job.status}`;
    if (reportedRef.current === key) return;
    reportedRef.current = key;
    if (job.status === AI_JOB_STATE.SUCCEEDED) onSucceededRef.current?.(job.result, job);
    else onFailedRef.current?.(job.error, job);
  }, [jobId, job]);

  const start = useCallback(async (starter) => {
    starterRef.current = starter;
    reportedRef.current = null;
    setStartError(null);
    setJobId(null);
    setStarting(true);
    try {
      const response = await starter();
      const id = extractJobId(response);
      if (!id) {
        throw Object.assign(new Error('The server did not return an AI job'), {
          code: 'AI_JOB_FAILED'
        });
      }
      setJobId(id);
      setRunId((current) => current + 1);
      return id;
    } catch (caught) {
      setStartError(caught);
      return null;
    } finally {
      setStarting(false);
    }
  }, []);

  const track = useCallback((existingJobId) => {
    reportedRef.current = null;
    setStartError(null);
    setJobId(existingJobId);
    setRunId((current) => current + 1);
  }, []);

  const retry = useCallback(() => {
    if (starterRef.current) return start(starterRef.current);
    return Promise.resolve(null);
  }, [start]);

  const reset = useCallback(() => {
    starterRef.current = null;
    reportedRef.current = null;
    setStartError(null);
    setStarting(false);
    setJobId(null);
  }, []);

  return {
    status,
    job,
    result: status === AI_JOB_STATE.SUCCEEDED ? (job?.result ?? null) : null,
    error,
    connectionProblem,
    isBusy: BUSY.has(status),
    start,
    track,
    retry,
    reset
  };
}
