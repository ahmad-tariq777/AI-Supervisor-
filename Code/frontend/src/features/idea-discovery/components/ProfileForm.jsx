import { useState } from 'react';
import { FiCheckCircle, FiSave } from 'react-icons/fi';
import { fieldErrorsFrom, messageForError } from '../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../shared/components/common/ErrorBanner.jsx';
import FieldError from '../../../shared/components/common/FieldError.jsx';
import { formatDateTime } from '../../../shared/utils/format.js';
import { PROFILE_FIELDS } from '../constants.js';
import { cleanProfile, profileFromDiscovery, sameProfile, validateProfile } from '../utils/validation.js';
import ListField from './ListField.jsx';

function serverErrorsByField(error) {
  const byField = {};
  for (const [path, message] of Object.entries(fieldErrorsFrom(error))) {
    const field = path.split('.')[0];
    if (!byField[field]) byField[field] = message;
  }
  return byField;
}

export default function ProfileForm({ discovery, locked = false, lockedReason = '', onSave }) {
  const saved = profileFromDiscovery(discovery);
  const [form, setForm] = useState(saved);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [working, setWorking] = useState(null);
  const [notice, setNotice] = useState('');

  const dirty = !sameProfile(form, saved);
  const confirmed = Boolean(discovery.confirmedAt);
  const disabled = locked || working !== null;

  const setField = (key) => (value) => {
    setNotice('');
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleText = (event) => {
    setNotice('');
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const submit = async (confirm) => {
    const errors = validateProfile(form, { confirm });
    setFieldErrors(errors);
    setError('');
    setNotice('');
    if (Object.keys(errors).length > 0) return;

    setWorking(confirm ? 'confirm' : 'save');
    try {
      const updated = await onSave(cleanProfile(form), confirm);
      if (updated) setForm(profileFromDiscovery(updated));
      setNotice(confirm ? 'Profile saved and confirmed.' : 'Changes saved.');
    } catch (caught) {
      const serverErrors = serverErrorsByField(caught);
      setFieldErrors(serverErrors);
      if (Object.keys(serverErrors).length === 0) setError(messageForError(caught));
    } finally {
      setWorking(null);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submit(false);
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <ErrorBanner message={error} />
      {locked && lockedReason && <p className="notice-banner">{lockedReason}</p>}

      {PROFILE_FIELDS.map((field) => {
        if (field.kind === 'list') {
          return (
            <ListField
              key={field.key}
              id={`profile-${field.key}`}
              label={field.label}
              hint={field.hint}
              required={field.required}
              items={form[field.key]}
              error={fieldErrors[field.key]}
              disabled={disabled}
              onChange={setField(field.key)}
            />
          );
        }
        return (
          <div className="form-field" key={field.key}>
            <label htmlFor={`profile-${field.key}`}>
              {field.label} <span className="muted">{field.required ? '(required)' : '(optional)'}</span>
            </label>
            <p className="muted field-hint" id={`profile-${field.key}-hint`}>
              {field.hint}
            </p>
            <input
              id={`profile-${field.key}`}
              name={field.key}
              type="text"
              value={form[field.key]}
              disabled={disabled}
              onChange={handleText}
              aria-invalid={Boolean(fieldErrors[field.key])}
              aria-describedby={
                fieldErrors[field.key]
                  ? `profile-${field.key}-hint profile-${field.key}-error`
                  : `profile-${field.key}-hint`
              }
            />
            <FieldError id={`profile-${field.key}-error`} message={fieldErrors[field.key]} />
          </div>
        );
      })}

      {confirmed && dirty && (
        <p className="notice-banner">Saving these changes removes your confirmation. Confirm the profile again afterwards.</p>
      )}

      <div className="form-actions">
        <button className="btn btn-secondary" type="submit" disabled={disabled || !dirty}>
          <FiSave aria-hidden="true" />
          {working === 'save' ? 'Saving...' : 'Save changes'}
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={disabled || (confirmed && !dirty)}
          onClick={() => submit(true)}
        >
          <FiCheckCircle aria-hidden="true" />
          {working === 'confirm' ? 'Confirming...' : confirmed && !dirty ? 'Confirmed' : 'Save and confirm profile'}
        </button>
        {notice && (
          <span className="success-text" role="status">
            {notice}
          </span>
        )}
      </div>
      {confirmed && !dirty && (
        <p className="muted">Confirmed on {formatDateTime(discovery.confirmedAt)}.</p>
      )}
    </form>
  );
}
