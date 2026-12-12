import { useCallback, useEffect, useRef, useState } from 'react';
import { FiArrowRight, FiBell, FiCheckCircle } from 'react-icons/fi';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import useNotifications from '../hooks/useNotifications.js';
import NotificationItem from './NotificationItem.jsx';

const MAX_BADGE = 99;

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
        className="btn btn-ghost notification-toggle"
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <FiBell aria-hidden="true" />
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
              className="btn btn-ghost"
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
            >
              <FiCheckCircle aria-hidden="true" />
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
              <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
