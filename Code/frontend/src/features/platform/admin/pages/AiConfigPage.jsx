import { useEffect, useState } from 'react';
import { FiActivity, FiRotateCcw, FiSave } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { fieldErrorsFrom, messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES } from '../../../../shared/router/roleHome.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import { formatDateTime } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { AI_LIMITS } from '../constants.js';
import { NumberField, TextAreaField, TextField, ToggleField } from '../components/FormFields.jsx';

const KEEP_ALIVE = /^(-1|[0-9]{1,4}(s|m|h))$/;

const BOOLEAN_PATHS = ['isEnabled', 'rag.enabled'];
const TEXT_PATHS = ['ollamaBaseUrl', 'modelName', 'parameters.keepAlive', 'rag.embeddingModel'];
const LIST_PATHS = ['rag.allowedDomains', 'rag.deniedDomains'];

const NUMBER_FIELDS = [
  { path: 'parameters.numCtx', label: 'Context window (tokens)', limits: AI_LIMITS.numCtx, integer: true },
  {
    path: 'parameters.temperatureStructured',
    label: 'Temperature for structured output',
    limits: AI_LIMITS.temperature
  },
  {
    path: 'parameters.temperatureConversation',
    label: 'Temperature for conversation',
    limits: AI_LIMITS.temperature
  },
  {
    path: 'parameters.maxConcurrentGenerations',
    label: 'Concurrent generations',
    limits: AI_LIMITS.maxConcurrentGenerations,
    integer: true
  },
  { path: 'rag.chunkSize', label: 'Chunk size (characters)', limits: AI_LIMITS.chunkSize, integer: true },
  {
    path: 'rag.chunkOverlapPercent',
    label: 'Chunk overlap (%)',
    limits: AI_LIMITS.chunkOverlapPercent
  },
  { path: 'rag.topK', label: 'Chunks retrieved per question', limits: AI_LIMITS.topK, integer: true },
  {
    path: 'rag.minRelevanceScore',
    label: 'Minimum relevance score',
    limits: AI_LIMITS.minRelevanceScore
  }
];

const getPath = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);

function setPath(target, path, value) {
  const keys = path.split('.');
  let node = target;
  for (const key of keys.slice(0, -1)) {
    node[key] = node[key] ?? {};
    node = node[key];
  }
  node[keys[keys.length - 1]] = value;
}

function parseDomains(text) {
  const entries = text
    .split(/[\s,]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(entries)];
}

function toForm(config) {
  const form = {};
  for (const path of BOOLEAN_PATHS) form[path] = Boolean(getPath(config, path));
  for (const path of TEXT_PATHS) form[path] = String(getPath(config, path) ?? '');
  for (const { path } of NUMBER_FIELDS) form[path] = String(getPath(config, path) ?? '');
  for (const path of LIST_PATHS) form[path] = (getPath(config, path) ?? []).join('\n');
  return form;
}

function buildPatch(form, config) {
  const patch = {};
  const errors = {};
  const put = (path, value) => {
    if (JSON.stringify(value) !== JSON.stringify(getPath(config, path))) setPath(patch, path, value);
  };

  for (const path of BOOLEAN_PATHS) put(path, form[path]);

  for (const path of TEXT_PATHS) {
    const value = form[path].trim();
    if (!value) errors[path] = 'This field is required';
    else if (path === 'parameters.keepAlive' && !KEEP_ALIVE.test(value)) {
      errors[path] = 'Use a value like 30m, 2h, 90s or -1';
    } else put(path, value);
  }

  for (const { path, limits, integer } of NUMBER_FIELDS) {
    const raw = form[path].trim();
    const number = Number(raw);
    if (raw === '' || !Number.isFinite(number)) errors[path] = 'Enter a number';
    else if (integer && !Number.isInteger(number)) errors[path] = 'Enter a whole number';
    else if (number < limits.min || number > limits.max) {
      errors[path] = `Enter a value from ${limits.min} to ${limits.max}`;
    } else put(path, number);
  }

  const allowed = parseDomains(form['rag.allowedDomains']);
  const denied = parseDomains(form['rag.deniedDomains']);
  const overlap = allowed.filter((domain) => denied.includes(domain));
  if (overlap.length > 0) {
    errors['rag.deniedDomains'] = `A domain cannot be both allowed and denied: ${overlap.join(', ')}`;
  } else {
    put('rag.allowedDomains', allowed);
    put('rag.deniedDomains', denied);
  }

  return { patch, errors };
}

export default function AiConfigPage() {
  const { user } = useAuth();
  const canEdit = user.role === ROLES.SUB_ADMIN;
  const { data: config, loading, error, reload } = useApiResource(
    (signal) => adminApi.getAiConfig(signal),
    []
  );
  const [form, setForm] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (config) setForm(toForm(config));
  }, [config]);

  const setValue = (path) => (value) => {
    setForm((current) => ({ ...current, [path]: value }));
    setNotice('');
  };

  const handleReset = () => {
    setForm(toForm(config));
    setFieldErrors({});
    setFormError('');
    setNotice('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setNotice('');
    setFormError('');
    const { patch, errors } = buildPatch(form, config);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError('Check the highlighted fields.');
      return;
    }
    if (Object.keys(patch).length === 0) {
      setNotice('There are no changes to save.');
      return;
    }

    setSaving(true);
    try {
      const result = await adminApi.updateAiConfig(patch);
      setNotice(result.changed ? 'AI configuration saved.' : 'There are no changes to save.');
      reload();
    } catch (failure) {
      const fields = fieldErrorsFrom(failure);
      setFieldErrors(fields);
      setFormError(
        Object.keys(fields).length > 0 ? 'Check the highlighted fields.' : messageForError(failure)
      );
    } finally {
      setSaving(false);
    }
  };

  const numberField = (field) => (
    <NumberField
      key={field.path}
      id={`ai-${field.path}`}
      label={field.label}
      value={form[field.path]}
      error={fieldErrors[field.path]}
      hint={`${field.limits.min} to ${field.limits.max}`}
      min={field.limits.min}
      max={field.limits.max}
      onChange={setValue(field.path)}
    />
  );

  const numberFor = (path) => NUMBER_FIELDS.find((field) => field.path === path);

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>AI configuration</h1>
        <Link className="btn btn-secondary" to="/admin/ai-status">
          <FiActivity aria-hidden="true" />
          AI service status
        </Link>
      </div>

      {!canEdit && (
        <div className="notice-banner" role="status">
          You have view access. Only a Sub Admin can change the AI configuration.
        </div>
      )}
      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !config && <p className="muted">Loading configuration...</p>}

      {config && form && (
        <form className="page-stack" onSubmit={handleSubmit} noValidate>
          <fieldset className="form-fieldset" disabled={!canEdit || saving}>
            <section className="card" aria-labelledby="service-heading">
              <h2 id="service-heading">Ollama connection</h2>
              <ToggleField
                id="ai-enabled"
                label="AI features are switched on"
                hint="When off, AI features stop and the rest of the platform keeps working."
                checked={form.isEnabled}
                onChange={setValue('isEnabled')}
              />
              <div className="form-grid">
                <TextField
                  id="ai-ollamaBaseUrl"
                  label="Ollama address"
                  value={form.ollamaBaseUrl}
                  error={fieldErrors.ollamaBaseUrl}
                  hint="For example http://127.0.0.1:11434"
                  onChange={setValue('ollamaBaseUrl')}
                />
                <TextField
                  id="ai-modelName"
                  label="Model"
                  value={form.modelName}
                  error={fieldErrors.modelName}
                  hint="For example llama3.2:3b"
                  onChange={setValue('modelName')}
                />
              </div>
              <p className="muted field-hint">
                Changing the address or model, or switching AI on, checks that Ollama answers and
                has the model installed before saving.
              </p>
            </section>

            <section className="card" aria-labelledby="parameters-heading">
              <h2 id="parameters-heading">Model parameters</h2>
              <div className="form-grid">
                {numberField(numberFor('parameters.numCtx'))}
                {numberField(numberFor('parameters.temperatureStructured'))}
                {numberField(numberFor('parameters.temperatureConversation'))}
                {numberField(numberFor('parameters.maxConcurrentGenerations'))}
                <TextField
                  id="ai-keepAlive"
                  label="Keep model loaded for"
                  value={form['parameters.keepAlive']}
                  error={fieldErrors['parameters.keepAlive']}
                  hint="Such as 30m, 2h, 90s or -1"
                  onChange={setValue('parameters.keepAlive')}
                />
              </div>
            </section>

            <section className="card" aria-labelledby="rag-heading">
              <h2 id="rag-heading">Retrieval (RAG)</h2>
              <ToggleField
                id="ai-rag-enabled"
                label="Use retrieval for research"
                checked={form['rag.enabled']}
                onChange={setValue('rag.enabled')}
              />
              <div className="form-grid">
                <TextField
                  id="ai-embeddingModel"
                  label="Embedding model"
                  value={form['rag.embeddingModel']}
                  error={fieldErrors['rag.embeddingModel']}
                  onChange={setValue('rag.embeddingModel')}
                />
                {numberField(numberFor('rag.chunkSize'))}
                {numberField(numberFor('rag.chunkOverlapPercent'))}
                {numberField(numberFor('rag.topK'))}
                {numberField(numberFor('rag.minRelevanceScore'))}
              </div>
              <div className="form-grid">
                <TextAreaField
                  id="ai-allowedDomains"
                  label="Allowed domains"
                  value={form['rag.allowedDomains']}
                  error={fieldErrors['rag.allowedDomains']}
                  hint="One domain per line, such as arxiv.org. Leave empty to allow any domain that is not denied."
                  onChange={setValue('rag.allowedDomains')}
                />
                <TextAreaField
                  id="ai-deniedDomains"
                  label="Denied domains"
                  value={form['rag.deniedDomains']}
                  error={fieldErrors['rag.deniedDomains']}
                  hint="One domain per line. A domain cannot be in both lists."
                  onChange={setValue('rag.deniedDomains')}
                />
              </div>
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
                  {saving ? 'Saving...' : 'Save configuration'}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={handleReset}
                  disabled={saving}
                >
                  <FiRotateCcw aria-hidden="true" />
                  Discard changes
                </button>
              </>
            )}
            <p className="muted form-meta">
              {config.isDefault
                ? 'Showing the default values. Nothing has been saved yet.'
                : `Last saved ${formatDateTime(config.updatedAt)}${
                    config.updatedBy?.fullName ? ` by ${config.updatedBy.fullName}` : ''
                  }`}
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
