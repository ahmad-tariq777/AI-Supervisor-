import { FiInbox } from 'react-icons/fi';

export default function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      <FiInbox aria-hidden="true" />
      <h2>{title}</h2>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}
