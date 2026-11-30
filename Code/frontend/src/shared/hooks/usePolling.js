import { useCallback, useEffect, useRef, useState } from 'react';

const INITIAL_STATE = { data: null, error: null, polling: false, ticks: 0 };

const isPermanent = (error) =>
  Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 && error.status !== 429;

export default function usePolling(
  poll,
  {
    enabled = true,
    intervalMs = 2000,
    maxIntervalMs = 8000,
    backoffFactor = 1.5,
    maxConsecutiveErrors = 3,
    isDone = () => false,
    resetKey = 0
  } = {}
) {
  const [state, setState] = useState(INITIAL_STATE);
  const [version, setVersion] = useState(0);
  const pollRef = useRef(poll);
  const isDoneRef = useRef(isDone);
  pollRef.current = poll;
  isDoneRef.current = isDone;

  useEffect(() => {
    if (!enabled) {
      setState(INITIAL_STATE);
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    let timer = null;
    let delay = intervalMs;
    let failures = 0;
    let waitingForVisible = false;

    setState({ ...INITIAL_STATE, polling: true });

    const scheduleNext = () => {
      timer = window.setTimeout(tick, delay);
    };

    async function tick() {
      timer = null;
      if (signal.aborted) return;
      if (document.visibilityState === 'hidden') {
        waitingForVisible = true;
        return;
      }

      try {
        const data = await pollRef.current(signal);
        if (signal.aborted) return;
        failures = 0;
        const done = Boolean(isDoneRef.current(data));
        setState((current) => ({
          data,
          error: null,
          polling: !done,
          ticks: current.ticks + 1
        }));
        if (done) return;
        delay = Math.min(maxIntervalMs, Math.round(delay * backoffFactor));
        scheduleNext();
      } catch (error) {
        if (error?.name === 'AbortError' || signal.aborted) return;
        failures += 1;
        if (isPermanent(error) || failures >= maxConsecutiveErrors) {
          setState((current) => ({ ...current, error, polling: false }));
          return;
        }
        setState((current) => ({ ...current, error }));
        scheduleNext();
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && waitingForVisible) {
        waitingForVisible = false;
        tick();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    tick();

    return () => {
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, intervalMs, maxIntervalMs, backoffFactor, maxConsecutiveErrors, version, resetKey]);

  const restart = useCallback(() => setVersion((current) => current + 1), []);

  return { ...state, restart };
}
