import { FiAlertCircle } from 'react-icons/fi';

export default function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p className="field-error" id={id} role="alert">
      <FiAlertCircle aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
