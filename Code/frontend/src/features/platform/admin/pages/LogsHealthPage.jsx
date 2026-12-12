import { Fragment, useState } from 'react';
import { FiChevronDown, FiChevronUp, FiRefreshCw } from 'react-icons/fi';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  formatUptime
} from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { AI_TASK_OPTIONS, taskLabel } from '../constants.js';
import DateRangeFields from '../components/DateRangeFields.jsx';
import HealthBadge from '../components/HealthBadge.jsx';
import StatusChip from '../components/StatusChip.jsx';

const PAGE_SIZE = 20;

const yesNo = (value) => (value ? 'Yes' : 'No');

function HealthSection() {
  const { data: health, loading, error, reload } = useApiResource(
    (signal) => adminApi.getHealth(signal),
    []
  );
  const backend = health?.checks.backend;
  const database = health?.checks.database;
  const aiService = health?.checks.aiService;

  return (
    <section className="page-stack" aria-labelledby="health-heading">
      <div className="page-header">
        <h2 id="health-heading">System health</h2>
        <div className="form-actions">
          {health && (
            <p className="muted form-meta">Checked {formatDateTime(health.checkedAt)}</p>
          )}
          <button className="btn btn-secondary" type="button" onClick={reload} disabled={loading}>
            <FiRefreshCw aria-hidden="true" />
            {loading ? 'Checking...' : 'Check again'}
          </button>
        </div>
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !health && <p className="muted">Checking the platform...</p>}

      {health && (
        <>
          <p>
            Overall status: <HealthBadge status={health.status} />
          </p>
          <div className="check-grid">
            <article className="card" aria-labelledby="check-backend">
              <div className="check-head">
                <h3 id="check-backend">Backend</h3>
                <HealthBadge status={backend.status} />
              </div>
              <dl className="detail-list detail-list-compact">
                <div>
                  <dt>Uptime</dt>
                  <dd>{formatUptime(backend.uptimeSeconds)}</dd>
                </div>
                <div>
                  <dt>Environment</dt>
                  <dd>{backend.environment}</dd>
                </div>
                <div>
                  <dt>Node.js</dt>
                  <dd className="mono">{backend.nodeVersion}</dd>
                </div>
                <div>
                  <dt>Memory in use</dt>
                  <dd>{formatNumber(backend.memory.rssMb)} MB</dd>
                </div>
              </dl>
            </article>

            <article className="card" aria-labelledby="check-database">
              <div className="check-head">
                <h3 id="check-database">Database</h3>
                <HealthBadge status={database.status} />
              </div>
              <dl className="detail-list detail-list-compact">
                <div>
                  <dt>Connected</dt>
                  <dd>{yesNo(database.connected)}</dd>
                </div>
                <div>
                  <dt>State</dt>
                  <dd>{database.state}</dd>
                </div>
              </dl>
            </article>

            <article className="card" aria-labelledby="check-ai">
              <div className="check-head">
                <h3 id="check-ai">AI service</h3>
                <HealthBadge status={aiService.status} />
              </div>
              <dl className="detail-list detail-list-compact">
                <div>
                  <dt>Switched on</dt>
                  <dd>{aiService.enabled === null ? '-' : yesNo(aiService.enabled)}</dd>
                </div>
                <div>
                  <dt>Reachable</dt>
                  <dd>{yesNo(aiService.reachable)}</dd>
                </div>
                <div>
                  <dt>Ollama</dt>
                  <dd>{aiService.ollama ? (aiService.ollama.reachable ? 'Reachable' : 'Not reachable') : '-'}</dd>
                </div>
                <div>
                  <dt>Model</dt>
                  <dd className="mono">{aiService.ollama?.model ?? '-'}</dd>
                </div>
              </dl>
            </article>
          </div>
        </>
      )}
    </section>
  );
}

function LogsSection() {
  const [taskType, setTaskType] = useState('');
  const [outcome, setOutcome] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const { data, loading, error } = useApiResource(
    (signal) =>
      adminApi.listAiLogs(
        {
          page,
          limit: PAGE_SIZE,
          taskType: taskType || undefined,
          outcome: outcome || undefined,
          from: range.from || undefined,
          to: range.to || undefined
        },
        signal
      ),
    [page, taskType, outcome, range.from, range.to]
  );

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  return (
    <section className="page-stack" aria-labelledby="logs-heading">
      <div className="page-header">
        <h2 id="logs-heading">AI interaction log</h2>
      </div>

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field-sm">
            <label htmlFor="log-task">Task</label>
            <select id="log-task" value={taskType} onChange={changeFilter(setTaskType)}>
              <option value="">All tasks</option>
              {AI_TASK_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="log-outcome">Outcome</label>
            <select id="log-outcome" value={outcome} onChange={changeFilter(setOutcome)}>
              <option value="">All outcomes</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <DateRangeFields
            idPrefix="log"
            from={range.from}
            to={range.to}
            onChange={(next) => {
              setRange(next);
              setPage(1);
            }}
          />
        </div>
        {data && <p className="muted">{data.total === 1 ? '1 entry' : `${formatNumber(data.total)} entries`}</p>}
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !data && <p className="muted">Loading the log...</p>}

      {data && data.logs.length === 0 && (
        <EmptyState title="No log entries">No AI interactions match these filters.</EmptyState>
      )}

      {data && data.logs.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Task</th>
                <th scope="col">Outcome</th>
                <th scope="col">Model</th>
                <th scope="col">Attempt</th>
                <th scope="col">Duration</th>
                <th scope="col">
                  <span className="visually-hidden">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.logs.map((log) => {
                const open = openId === log.id;
                return (
                  <Fragment key={log.id}>
                    <tr>
                      <td>{formatDateTime(log.createdAt)}</td>
                      <td>{taskLabel(log.taskType)}</td>
                      <td>
                        <StatusChip tone={log.outcome === 'succeeded' ? 'success' : 'danger'}>
                          {log.outcome === 'succeeded' ? 'Succeeded' : 'Failed'}
                        </StatusChip>
                      </td>
                      <td className="mono">{log.model ?? '-'}</td>
                      <td>{log.attempt}</td>
                      <td>{formatDuration(log.durationMs)}</td>
                      <td>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          aria-expanded={open}
                          onClick={() => setOpenId(open ? null : log.id)}
                        >
                          {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
                          {open ? 'Hide' : 'Details'}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="row-detail">
                        <td colSpan={7}>
                          <dl className="detail-list detail-list-compact">
                            <div>
                              <dt>Request ID</dt>
                              <dd className="mono">{log.requestId ?? '-'}</dd>
                            </div>
                            <div>
                              <dt>Job ID</dt>
                              <dd className="mono">{log.jobId ?? '-'}</dd>
                            </div>
                            <div>
                              <dt>Project ID</dt>
                              <dd className="mono">{log.projectId ?? '-'}</dd>
                            </div>
                            <div>
                              <dt>Prompt version</dt>
                              <dd className="mono">{log.promptVersion}</dd>
                            </div>
                            <div>
                              <dt>Validation</dt>
                              <dd>
                                {log.validation.passed === null
                                  ? '-'
                                  : log.validation.passed
                                    ? 'Passed'
                                    : `Failed (${log.validation.issueCount} ${
                                        log.validation.issueCount === 1 ? 'issue' : 'issues'
                                      })`}
                                {log.validation.redactions > 0 &&
                                  `, ${log.validation.redactions} redacted`}
                              </dd>
                            </div>
                            <div>
                              <dt>Retrieved sources</dt>
                              <dd className="mono">
                                {log.sourceIds.length > 0 ? log.sourceIds.join(', ') : '-'}
                              </dd>
                            </div>
                          </dl>
                          {log.parameters && (
                            <>
                              <p className="detail-label">Parameters</p>
                              <pre className="code-block">{JSON.stringify(log.parameters, null, 2)}</pre>
                            </>
                          )}
                          {Object.keys(log.mlVersions).length > 0 && (
                            <>
                              <p className="detail-label">ML model versions</p>
                              <pre className="code-block">{JSON.stringify(log.mlVersions, null, 2)}</pre>
                            </>
                          )}
                          {log.error && (
                            <>
                              <p className="detail-label">Error</p>
                              <p>
                                {[log.error.code, log.error.reason, log.error.message]
                                  .filter(Boolean)
                                  .join(' - ')}
                              </p>
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Pagination
          page={page}
          total={data.total}
          limit={data.limit}
          loading={loading}
          label="Log pages"
          onChange={setPage}
        />
      )}
    </section>
  );
}

export default function LogsHealthPage() {
  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Logs and health</h1>
      </div>
      <HealthSection />
      <LogsSection />
    </div>
  );
}
