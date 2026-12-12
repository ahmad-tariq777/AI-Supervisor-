import { useEffect, useId, useRef } from 'react';
import { FiAlertTriangle, FiHelpCircle } from 'react-icons/fi';
import ErrorBanner from './ErrorBanner.jsx';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  confirmDisabled = false,
  error = '',
  onConfirm,
  onCancel
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const busyRef = useRef(busy);
  const onCancelRef = useRef(onCancel);
  busyRef.current = busy;
  onCancelRef.current = onCancel;

  useEffect(() => {
    const previous = document.activeElement;
    const node = dialogRef.current;
    const initial = node?.querySelector('[data-autofocus]') ?? node?.querySelector(FOCUSABLE);
    initial?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!busyRef.current) onCancelRef.current();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previous && typeof previous.focus === 'function') previous.focus();
    };
  }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!busy && !confirmDisabled) onConfirm();
  };

  const handleBackdrop = (event) => {
    if (event.target === event.currentTarget && !busy) onCancel();
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={handleBackdrop}>
      <form
        className={danger ? 'dialog dialog-danger' : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        onSubmit={handleSubmit}
        noValidate
      >
        <h2 id={titleId}>
          {danger ? <FiAlertTriangle aria-hidden="true" /> : <FiHelpCircle aria-hidden="true" />}
          {title}
        </h2>
        <div className="dialog-body">{children}</div>
        <ErrorBanner message={error} />
        <div className="form-actions dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="submit"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            disabled={busy || confirmDisabled}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
