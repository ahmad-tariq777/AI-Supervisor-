import { useState } from 'react';
import ConfirmDialog from '../../../../shared/components/common/ConfirmDialog.jsx';
import FieldError from '../../../../shared/components/common/FieldError.jsx';
import { fieldErrorsFrom, messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import * as adminApi from '../api/adminApi.js';
import ReasonField, { reasonError } from './ReasonField.jsx';

export function StatusChangeDialog({ user, onCancel, onChanged }) {
  const activating = !user.isActive;
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reasonMessage, setReasonMessage] = useState('');

  const handleConfirm = async () => {
    const localError = reasonError(reason);
    setReasonMessage(localError);
    if (localError) return;

    setBusy(true);
    setError('');
    try {
      const updated = await adminApi.setUserStatus(user.id, {
        isActive: activating,
        reason: reason.trim()
      });
      onChanged(
        updated,
        activating ? `${user.fullName} can sign in again.` : `${user.fullName} has been deactivated.`
      );
    } catch (failure) {
      const fields = fieldErrorsFrom(failure);
      if (fields.reason) setReasonMessage(fields.reason);
      else setError(messageForError(failure));
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      title={activating ? 'Activate account' : 'Deactivate account'}
      confirmLabel={activating ? 'Activate' : 'Deactivate'}
      danger={!activating}
      busy={busy}
      error={error}
      onConfirm={handleConfirm}
      onCancel={onCancel}
    >
      <p>
        {activating
          ? `${user.fullName} (${user.email}) will be able to sign in again.`
          : `${user.fullName} (${user.email}) will lose access and cannot sign in until the account is activated again. Their projects and records are kept.`}
      </p>
      <ReasonField
        id="status-reason"
        value={reason}
        error={reasonMessage}
        onChange={setReason}
      />
    </ConfirmDialog>
  );
}

export function RoleChangeDialog({
  user,
  roles,
  title,
  intro,
  confirmLabel = 'Change role',
  danger = false,
  onCancel,
  onChanged
}) {
  const [role, setRole] = useState(roles[0]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reasonMessage, setReasonMessage] = useState('');
  const [roleMessage, setRoleMessage] = useState('');

  const handleConfirm = async () => {
    const localError = reasonError(reason);
    setReasonMessage(localError);
    setRoleMessage('');
    if (localError) return;

    setBusy(true);
    setError('');
    try {
      const result = await adminApi.changeUserRole(user.id, { role, reason: reason.trim() });
      onChanged(result.user, `${user.fullName} is now ${ROLE_LABELS[role] ?? role}.`);
    } catch (failure) {
      const fields = fieldErrorsFrom(failure);
      if (fields.reason) setReasonMessage(fields.reason);
      if (fields.role) setRoleMessage(fields.role);
      if (!fields.reason && !fields.role) setError(messageForError(failure));
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      title={title}
      confirmLabel={confirmLabel}
      danger={danger}
      busy={busy}
      error={error}
      onConfirm={handleConfirm}
      onCancel={onCancel}
    >
      <p>
        {intro ??
          `${user.fullName} (${user.email}) is currently ${ROLE_LABELS[user.role] ?? user.role}.`}
      </p>
      {roles.length > 1 && (
        <div className="form-field">
          <label htmlFor="role-select">New role</label>
          <select
            id="role-select"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            data-autofocus
          >
            {roles.map((value) => (
              <option key={value} value={value}>
                {ROLE_LABELS[value] ?? value}
              </option>
            ))}
          </select>
          <FieldError id="role-select-error" message={roleMessage} />
        </div>
      )}
      <ReasonField id="role-reason" value={reason} error={reasonMessage} onChange={setReason} />
    </ConfirmDialog>
  );
}
