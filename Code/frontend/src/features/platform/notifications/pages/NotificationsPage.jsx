import { useEffect, useState } from 'react';
import { FiCheckCircle, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import * as notificationsApi from '../api/notificationsApi.js';
import NotificationItem from '../components/NotificationItem.jsx';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  announceNotificationsChanged
} from '../hooks/useNotifications.js';

const PAGE_SIZE = 15;

export default function NotificationsPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [actionError, setActionError] = useState('');

  const { data, loading, error, reload } = useApiResource(
    (signal) => notificationsApi.listNotifications({ page, limit: PAGE_SIZE, status }, signal),
    [page, status]
  );

  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, reload);
  }, [reload]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  useEffect(() => {
    if (data && data.notifications.length === 0 && page > totalPages) setPage(totalPages);
  }, [data, page, totalPages]);

  const run = async (action) => {
    setActionError('');
    try {
      await action();
    } catch (failure) {
      setActionError(messageForError(failure));
    } finally {
      announceNotificationsChanged();
    }
  };

  const handleMarkRead = (notificationId) => run(() => notificationsApi.markRead(notificationId));

  const handleMarkAll = () => run(() => notificationsApi.markAllRead());

  const handleSelect = async (notification) => {
    if (!notification.read) await handleMarkRead(notification.id);
    if (notification.link) navigate(notification.link);
  };

  const handleStatusChange = (event) => {
    setStatus(event.target.value);
    setPage(1);
  };

  const unreadCount = data?.unreadCount ?? 0;

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Notifications</h1>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={handleMarkAll}
          disabled={unreadCount === 0}
        >
          <FiCheckCircle aria-hidden="true" />
          Mark all as read
        </button>
      </div>

      <div className="toolbar">
        <div className="form-field toolbar-field">
          <label htmlFor="notification-status">Show</label>
          <select id="notification-status" value={status} onChange={handleStatusChange}>
            <option value="all">All notifications</option>
            <option value="unread">Unread only</option>
          </select>
        </div>
        {data && (
          <p className="muted">
            {unreadCount === 0 ? 'No unread notifications' : `${unreadCount} unread`}
          </p>
        )}
      </div>

      <ErrorBanner message={actionError || (error ? messageForError(error) : '')} />
      {loading && !data && <p className="muted">Loading notifications...</p>}

      {data && data.notifications.length === 0 && (
        <EmptyState title={status === 'unread' ? 'Nothing unread' : 'No notifications yet'}>
          {status === 'unread'
            ? 'You are all caught up.'
            : 'Updates about your projects, invitations and tasks will appear here.'}
        </EmptyState>
      )}

      {data && data.notifications.length > 0 && (
        <ul className="notification-list notification-list-page">
          {data.notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              onSelect={handleSelect}
              onMarkRead={handleMarkRead}
            />
          ))}
        </ul>
      )}

      {data && totalPages > 1 && (
        <nav className="pagination" aria-label="Notification pages">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => setPage((current) => current - 1)}
            disabled={page <= 1 || loading}
          >
            <FiChevronLeft aria-hidden="true" />
            Previous
          </button>
          <span className="muted">
            Page {page} of {totalPages}
          </span>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => setPage((current) => current + 1)}
            disabled={page >= totalPages || loading}
          >
            Next
            <FiChevronRight aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
