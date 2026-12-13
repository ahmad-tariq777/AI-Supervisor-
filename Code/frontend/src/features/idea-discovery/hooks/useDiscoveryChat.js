import { useCallback, useEffect, useRef, useState } from 'react';
import useAiJob from '../../../shared/hooks/useAiJob.js';
import * as discoveryApi from '../api/discoveryApi.js';

export default function useDiscoveryChat(projectId) {
  const [discovery, setDiscovery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [pending, setPending] = useState(null);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  const refresh = useCallback(async () => {
    try {
      const data = await discoveryApi.getDiscovery(projectIdRef.current);
      setDiscovery(data);
      setLoadError(null);
      return data;
    } catch (error) {
      if (error?.name !== 'AbortError') setLoadError(error);
      return null;
    }
  }, []);

  const job = useAiJob({
    onSucceeded: () => {
      refresh();
    },
    onFailed: () => {
      refresh();
    }
  });
  const { track, start: startJob } = job;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setDiscovery(null);

    discoveryApi
      .getDiscovery(projectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setDiscovery(data);
        setLoading(false);
        if (data.activeJobId) track(data.activeJobId);
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || controller.signal.aborted) return;
        setLoadError(error);
        setLoading(false);
      });

    return () => controller.abort();
  }, [projectId, track]);

  const send = useCallback(
    async (content) => {
      setPending(content);
      const id = await startJob(async () => {
        const response = await discoveryApi.sendMessage(projectIdRef.current, content);
        setDiscovery(response.discovery);
        setPending(null);
        return response;
      });
      if (id === null) setPending(null);
      return id !== null;
    },
    [startJob]
  );

  return { discovery, loading, loadError, pending, send, job, reload: refresh };
}
