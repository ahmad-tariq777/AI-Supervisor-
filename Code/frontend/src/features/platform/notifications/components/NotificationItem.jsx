import { formatDateTime, formatRelativeTime } from '../../../../shared/utils/format.js';
import { FiCheck } from 'react-icons/fi';
import { labelForType } from '../constants.js';

export default function NotificationItem({ notification, onSelect, onMarkRead }) {
  const { id, type, title, message, read, createdAt, link } = notification;

  return (
    <li className={read ? 'notification-item' : 'notification-item notification-item-unread'}>
      <button
        className="notification-main"
        type="button"
        onClick={() => onSelect(notification)}
        aria-label={`${read ? '' : 'Unread. '}${title}`}
      >
        <span className="notification-dot" aria-hidden="true" />
        <span className="notification-text">
          <span className="notification-title">{title}</span>
          <span className="notification-message">{message}</span>
          <span className="notification-meta">
            <span className="notification-type">{labelForType(type)}</span>
            <time dateTime={new Date(createdAt).toISOString()} title={formatDateTime(createdAt)}>
              {formatRelativeTime(createdAt)}
            </time>
            {link && <span className="visually-hidden">Opens a related page</span>}
          </span>
        </span>
      </button>
      {onMarkRead && !read && (
        <button
          className="btn btn-ghost notification-action"
          type="button"
          onClick={() => onMarkRead(id)}
        >
          <FiCheck aria-hidden="true" />
          Mark as read
        </button>
      )}
    </li>
  );
}
