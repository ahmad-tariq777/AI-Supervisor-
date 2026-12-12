import { FiAlertCircle } from 'react-icons/fi';

export default function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div className="error-banner" role="alert">
      <FiAlertCircle aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
