import { useCallback, useEffect, useRef, useState } from 'react';
import * as notificationsApi from '../api/notificationsApi.js';

export const NOTIFICATIONS_CHANGED_EVENT = 'aps:notifications-changed';

const DEFAULT_POLL_MS = 30000;

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

const INITIAL_STATE = { unreadCount: 0, items: [], loading: false, error: null };

export default function useNotifications({
  limit = 8,
  pollMs = DEFAULT_POLL_MS,
  withItems = false
} = {}) {
  const [state, setState] = useState(INITIAL_STATE);
  const withItemsRef = useRef(withItems);
  const limitRef = useRef(limit);
  withItemsRef.current = withItems;
  limitRef.current = limit;

  const sync = useCallback(async (signal) => {
    const wantItems = withItemsRef.current;
    if (wantItems) setState((current) => ({ ...current, loading: true }));

    try {
      if (wantItems) {
        const data = await notificationsApi.listNotifications({ limit: limitRef.current }, signal);
        if (signal.aborted) return;
        setState({
          unreadCount: data.unreadCount,
          items: data.notifications,
          loading: false,
          error: null
        });
      } else {
        const data = await notificationsApi.getUnreadCount(signal);
        if (signal.aborted) return;
        setState((current) => ({
          ...current,
          unreadCount: data.unreadCount,
          loading: false,
          error: null
        }));
      }
    } catch (error) {
      if (error?.name === 'AbortError' || signal.aborted) return;
      setState((current) => ({ ...current, loading: false, error }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    sync(signal);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') sync(signal);
    }, pollMs);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') sync(signal);
    };
    const handleChange = () => sync(signal);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChange);

    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChange);
    };
  }, [sync, pollMs, withItems]);

  const markRead = useCallback(async (notificationId) => {
    setState((current) => {
      const target = current.items.find((item) => item.id === notificationId);
      const wasUnread = Boolean(target) && !target.read;
      return {
        ...current,
        items: current.items.map((item) =>
          item.id === notificationId ? { ...item, read: true } : item
        ),
        unreadCount: wasUnread ? Math.max(0, current.unreadCount - 1) : current.unreadCount
      };
    });

    try {
      await notificationsApi.markRead(notificationId);
    } catch (error) {
      setState((current) => ({ ...current, error }));
    } finally {
      announceNotificationsChanged();
    }
  }, []);

  const markAllRead = useCallback(async () => {
    setState((current) => ({
      ...current,
      items: current.items.map((item) => ({ ...item, read: true })),
      unreadCount: 0
    }));

    try {
      await notificationsApi.markAllRead();
    } catch (error) {
      setState((current) => ({ ...current, error }));
    } finally {
      announceNotificationsChanged();
    }
  }, []);

  return {
    unreadCount: state.unreadCount,
    items: state.items,
    loading: state.loading,
    error: state.error,
    markRead,
    markAllRead
  };
}
