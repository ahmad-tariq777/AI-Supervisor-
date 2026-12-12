import { useState } from 'react';
import { FiPlay, FiRefreshCw, FiSliders } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES } from '../../../../shared/router/roleHome.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent
} from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { taskLabel } from '../constants.js';
import BarList from '../components/BarList.jsx';
import HealthBadge from '../components/HealthBadge.jsx';
import MetricCard from '../components/MetricCard.jsx';
import StatusChip from '../components/StatusChip.jsx';

const WINDOW_OPTIONS = [
  { value: 1, label: 'Last hour' },
  { value: 6, label: 'Last 6 hours' },
  { value: 24, label: 'Last 24 hours' },
  { value: 72, label: 'Last 3 days' },
  { value: 168, label: 'Last 7 days' }
];

const yesNo = (value) => (value ? 'Yes' : 'No');

export default function AiStatusPage() {
  const { user } = useAuth();
  const [windowHours, setWindowHours] = useState(24);
  const [request, setRequest] = useState({ probe: false, nonce: 0 });

  const { data: status, loading, error } = useApiResource(
    (signal) => adminApi.getAiStatus({ probe: request.probe, windowHours }, signal),
    [windowHours, request]
  );

  const refresh = (probe) => setRequest((current) => ({ probe, nonce: current.nonce + 1 }));

  const handleWindowChange = (event) => {
    setWindowHours(Number(event.target.value));
    refresh(false);
  };

  const probing = loading && request.probe;
  const ollama = status?.service.ollama;
  const generation = ollama?.generation;

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>AI service status</h1>
        <Link className="btn btn-secondary" to="/admin/ai-config">
          <FiSliders aria-hidden="true" />
          {user.role === ROLES.SUB_ADMIN ? 'Edit configuration' : 'View configuration'}
        </Link>
      </div>

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field-sm">
            <label htmlFor="ai-window">Usage period</label>
            <select id="ai-window" value={windowHours} onChange={handleWindowChange}>
              {WINDOW_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-actions">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => refresh(false)}
            disabled={loading}
          >
            <FiRefreshCw aria-hidden="true" />
            {loading && !request.probe ? 'Checking...' : 'Refresh'}
          </button>
          <button className="btn btn-primary" type="button" onClick={() => refresh(true)} disabled={loading}>
            <FiPlay aria-hidden="true" />
            {probing ? 'Testing...' : 'Run test generation'}
          </button>
        </div>
      </div>

      {probing && (
        <div className="notice-banner" role="status">
          Running a short test generation. This can take a minute on local hardware.
        </div>
      )}
      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !status && !error && <p className="muted">Checking the AI service...</p>}

      {status && (
        <>
          {!status.configuration.isEnabled && (
            <div className="notice-banner" role="status">
              AI features are switched off in the configuration. The rest of the platform still works.
            </div>
          )}

          <div className="metric-grid">
            <div className="card metric">
              <p className="metric-label">AI service</p>
              <p className="metric-value metric-value-text">
                <HealthBadge status={status.service.status} />
              </p>
              <p className="muted metric-hint">Checked {formatDateTime(status.checkedAt)}</p>
            </div>
            <MetricCard label="Ollama reachable" value={yesNo(status.service.ollama?.reachable)} />
            <MetricCard label="Model installed" value={yesNo(status.service.ollama?.modelInstalled)} />
            <MetricCard
              label="Jobs queued"
              value={formatNumber(status.queue.queued)}
              hint={`${formatNumber(status.queue.running)} running`}
            />
          </div>

          <section className="card" aria-labelledby="ollama-heading">
            <h2 id="ollama-heading">Ollama</h2>
            <dl className="detail-list">
              <div>
                <dt>Address</dt>
                <dd className="mono">{status.configuration.ollamaBaseUrl}</dd>
              </div>
              <div>
                <dt>Configured model</dt>
                <dd className="mono">{status.configuration.modelName}</dd>
              </div>
              <div>
                <dt>Service reachable</dt>
                <dd>{yesNo(status.service.reachable)}</dd>
              </div>
              <div>
                <dt>Service healthy</dt>
                <dd>{yesNo(status.service.healthy)}</dd>
              </div>
              <div>
                <dt>Test generation</dt>
                <dd>
                  {!generation && <span className="muted">Not run</span>}
                  {generation && generation.busy && <span>Skipped, the AI is busy</span>}
                  {generation && !generation.busy && (
                    <span>
                      {generation.ok ? 'Passed' : 'Failed'}
                      {generation.latencyMs !== null && ` in ${formatDuration(generation.latencyMs)}`}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Installed models</dt>
                <dd>
                  {ollama && ollama.installedModels.length > 0 ? (
                    <span className="mono">{ollama.installedModels.join(', ')}</span>
                  ) : (
                    <span className="muted">None reported</span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card" aria-labelledby="usage-heading">
            <h2 id="usage-heading">Usage</h2>
            <div className="metric-grid">
              <MetricCard label="Requests" value={formatNumber(status.usage.total)} />
              <MetricCard label="Succeeded" value={formatNumber(status.usage.succeeded)} />
              <MetricCard label="Failed" value={formatNumber(status.usage.failed)} />
              <MetricCard label="Failure rate" value={formatPercent(status.usage.failureRate)} />
              <MetricCard label="Average duration" value={formatDuration(status.usage.averageDurationMs)} />
              <MetricCard label="95th percentile" value={formatDuration(status.usage.p95DurationMs)} />
            </div>
            {status.usage.sampleTruncated && (
              <p className="muted field-hint">
                Task breakdown and durations use the most recent {formatNumber(status.usage.sampleSize)}{' '}
                requests in this period.
              </p>
            )}
            <h3>Requests by task</h3>
            <BarList
              items={Object.entries(status.usage.byTaskType)
                .map(([key, value]) => ({ key, label: taskLabel(key), value }))
                .sort((a, b) => b.value - a.value)}
              emptyText="No AI requests in this period."
            />
          </section>

          <section className="card" aria-labelledby="errors-heading">
            <h2 id="errors-heading">Recent errors</h2>
            {status.recentErrors.length === 0 && (
              <EmptyState title="No recent errors">No failed AI requests in this period.</EmptyState>
            )}
            {status.recentErrors.length > 0 && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Task</th>
                      <th scope="col">Attempt</th>
                      <th scope="col">Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {status.recentErrors.map((item) => (
                      <tr key={item.id}>
                        <td>{formatDateTime(item.at)}</td>
                        <td>{taskLabel(item.taskType)}</td>
                        <td>{item.attempt}</td>
                        <td>
                          {item.code && <StatusChip tone="danger">{item.code}</StatusChip>}
                          {item.message && <p className="cell-sub">{item.message}</p>}
                          {item.reason && <p className="muted cell-sub">{item.reason}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
