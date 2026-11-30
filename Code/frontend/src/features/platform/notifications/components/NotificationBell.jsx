import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import useNotifications from '../hooks/useNotifications.js';
import NotificationItem from './NotificationItem.jsx';

const MAX_BADGE = 99;

function BellIcon() {
  return (
    <svg
      className="notification-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const toggleRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { unreadCount, items, loading, error, markRead, markAllRead } = useNotifications({
    withItems: open
  });

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (notification) => {
    if (!notification.read) markRead(notification.id);
    if (notification.link) {
      navigate(notification.link);
    }
    close();
  };

  const badge = unreadCount > MAX_BADGE ? `${MAX_BADGE}+` : String(unreadCount);
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <div className="notification-bell" ref={rootRef}>
      <button
        ref={toggleRef}
        className="btn btn-quiet notification-toggle"
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div id="notification-panel" className="notification-panel" role="region" aria-label="Notifications">
          <div className="notification-panel-header">
            <h2>Notifications</h2>
            <button
              className="btn btn-quiet"
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
            >
              Mark all as read
            </button>
          </div>

          <ErrorBanner message={error ? messageForError(error) : ''} />

          {loading && items.length === 0 && <p className="muted notification-note">Loading...</p>}

          {!loading && !error && items.length === 0 && (
            <p className="muted notification-note">You have no notifications yet.</p>
          )}

          {items.length > 0 && (
            <ul className="notification-list">
              {items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onSelect={handleSelect}
                />
              ))}
            </ul>
          )}

          <div className="notification-panel-footer">
            <Link to="/notifications" onClick={close}>
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
