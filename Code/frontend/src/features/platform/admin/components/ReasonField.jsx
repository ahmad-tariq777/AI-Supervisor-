import FieldError from '../../../../shared/components/common/FieldError.jsx';

export const REASON_MIN = 3;
export const REASON_MAX = 500;

export function reasonError(value) {
  const text = value.trim();
  if (!text) return '';
  if (text.length < REASON_MIN) return `Reason must be at least ${REASON_MIN} characters`;
  return '';
}

export default function ReasonField({ id, value, error, onChange }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>Reason (optional)</label>
      <textarea
        id={id}
        rows={3}
        maxLength={REASON_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <p className="muted field-hint">Saved with the change in the audit trail.</p>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
