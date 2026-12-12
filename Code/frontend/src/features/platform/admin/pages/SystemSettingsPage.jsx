import { useEffect, useState } from 'react';
import { FiRotateCcw, FiSave } from 'react-icons/fi';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES } from '../../../../shared/router/roleHome.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import { formatDateTime } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { ToggleField } from '../components/FormFields.jsx';

function toForm(settings) {
  return {
    supervisorApprovalRequired: Boolean(settings.supervisorApprovalRequired),
    emailEnabled: Boolean(settings.notifications?.emailEnabled)
  };
}

function buildPatch(form, settings) {
  const patch = {};
  if (form.supervisorApprovalRequired !== Boolean(settings.supervisorApprovalRequired)) {
    patch.supervisorApprovalRequired = form.supervisorApprovalRequired;
  }
  if (form.emailEnabled !== Boolean(settings.notifications?.emailEnabled)) {
    patch.notifications = { emailEnabled: form.emailEnabled };
  }
  return patch;
}

export default function SystemSettingsPage() {
  const { user } = useAuth();
  const canEdit = user.role === ROLES.SUB_ADMIN;
  const { data: settings, loading, error, reload } = useApiResource(
    (signal) => adminApi.getSettings(signal),
    []
  );
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) setForm(toForm(settings));
  }, [settings]);

  const setValue = (key) => (value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setNotice('');
    setFormError('');
    const patch = buildPatch(form, settings);
    if (Object.keys(patch).length === 0) {
      setNotice('There are no changes to save.');
      return;
    }

    setSaving(true);
    try {
      const result = await adminApi.updateSettings(patch);
      setNotice(result.changed ? 'Settings saved.' : 'There are no changes to save.');
      reload();
    } catch (failure) {
      setFormError(messageForError(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>System settings</h1>
      </div>

      {!canEdit && (
        <div className="notice-banner" role="status">
          You have view access. Only a Sub Admin can change platform settings.
        </div>
      )}
      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !settings && <p className="muted">Loading settings...</p>}

      {settings && form && (
        <form className="page-stack" onSubmit={handleSubmit} noValidate>
          <fieldset className="form-fieldset" disabled={!canEdit || saving}>
            <section className="card" aria-labelledby="completion-heading">
              <h2 id="completion-heading">Project completion</h2>
              <ToggleField
                id="setting-supervisor-approval"
                label="Require supervisor approval before certificates are issued"
                hint="When on, a supervisor must approve a completed project before its certificates are created."
                checked={form.supervisorApprovalRequired}
                onChange={setValue('supervisorApprovalRequired')}
              />
            </section>

            <section className="card" aria-labelledby="notifications-heading">
              <h2 id="notifications-heading">System notifications</h2>
              <ToggleField
                id="setting-email"
                label="Send notifications by email as well"
                hint="In-app notifications are always on."
                checked={form.emailEnabled}
                onChange={setValue('emailEnabled')}
              />
            </section>
          </fieldset>

          <ErrorBanner message={formError} />
          {notice && (
            <p className="success-text" role="status">
              {notice}
            </p>
          )}

          <div className="form-actions">
            {canEdit && (
              <>
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  <FiSave aria-hidden="true" />
                  {saving ? 'Saving...' : 'Save settings'}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => {
                    setForm(toForm(settings));
                    setNotice('');
                    setFormError('');
                  }}
                  disabled={saving}
                >
                  <FiRotateCcw aria-hidden="true" />
                  Discard changes
                </button>
              </>
            )}
            <p className="muted form-meta">
              {settings.isDefault
                ? 'Showing the default values. Nothing has been saved yet.'
                : `Last saved ${formatDateTime(settings.updatedAt)}${
                    settings.updatedBy?.fullName ? ` by ${settings.updatedBy.fullName}` : ''
                  }`}
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
