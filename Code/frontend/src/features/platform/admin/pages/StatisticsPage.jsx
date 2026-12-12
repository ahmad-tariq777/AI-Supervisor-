import { useState } from 'react';
import { FiRefreshCw } from 'react-icons/fi';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent
} from '../../../../shared/utils/format.js';
import { MODE_LABELS, STAGE_KEYS } from '../../projects/constants.js';
import * as adminApi from '../api/adminApi.js';
import { JOB_STATUS_LABELS, taskLabel } from '../constants.js';
import BarList from '../components/BarList.jsx';
import MetricCard from '../components/MetricCard.jsx';

const WINDOW_OPTIONS = [
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' },
  { value: 365, label: 'Last year' }
];

export default function StatisticsPage() {
  const [windowDays, setWindowDays] = useState(30);
  const { data: stats, loading, error, reload } = useApiResource(
    (signal) => adminApi.getStats({ windowDays }, signal),
    [windowDays]
  );

  const periodLabel = WINDOW_OPTIONS.find((option) => option.value === windowDays)?.label.toLowerCase();

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Statistics</h1>
      </div>

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field-sm">
            <label htmlFor="stats-window">Period for new activity</label>
            <select
              id="stats-window"
              value={windowDays}
              onChange={(event) => setWindowDays(Number(event.target.value))}
            >
              {WINDOW_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-actions">
          {stats && <p className="muted form-meta">Updated {formatDateTime(stats.generatedAt)}</p>}
          <button className="btn btn-secondary" type="button" onClick={reload} disabled={loading}>
            <FiRefreshCw aria-hidden="true" />
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !stats && <p className="muted">Loading statistics...</p>}

      {stats && (
        <>
          <section className="page-stack" aria-labelledby="users-heading">
            <h2 id="users-heading">Users</h2>
            <div className="metric-grid">
              <MetricCard label="Registered users" value={formatNumber(stats.users.total)} />
              <MetricCard label="Students" value={formatNumber(stats.users.students)} />
              <MetricCard label="Active accounts" value={formatNumber(stats.users.active)} />
              <MetricCard label="Deactivated accounts" value={formatNumber(stats.users.inactive)} />
              <MetricCard
                label="New users"
                value={formatNumber(stats.users.newInWindow)}
                hint={periodLabel}
              />
            </div>
            <div className="card">
              <h3>Users by role</h3>
              <BarList
                items={Object.entries(stats.users.byRole).map(([key, value]) => ({
                  key,
                  label: ROLE_LABELS[key] ?? key,
                  value
                }))}
              />
            </div>
          </section>

          <section className="page-stack" aria-labelledby="projects-heading">
            <h2 id="projects-heading">Projects</h2>
            <div className="metric-grid">
              <MetricCard label="All projects" value={formatNumber(stats.projects.total)} />
              <MetricCard label="Active projects" value={formatNumber(stats.projects.active)} />
              <MetricCard label="Completed projects" value={formatNumber(stats.projects.completed)} />
              <MetricCard label="Completion rate" value={formatPercent(stats.projects.completionRate)} />
              <MetricCard
                label="New projects"
                value={formatNumber(stats.projects.newInWindow)}
                hint={periodLabel}
              />
              <MetricCard label="Teams" value={formatNumber(stats.teams.total)} />
            </div>
            <div className="two-column">
              <div className="card">
                <h3>Projects by stage</h3>
                <BarList
                  items={STAGE_KEYS.map((key) => ({
                    key,
                    label: key,
                    value: stats.projects.byStage[key] ?? 0
                  }))}
                />
              </div>
              <div className="card">
                <h3>Projects by work mode</h3>
                <BarList
                  items={Object.entries(stats.projects.byMode).map(([key, value]) => ({
                    key,
                    label: MODE_LABELS[key] ?? key,
                    value
                  }))}
                />
              </div>
            </div>
          </section>

          <section className="page-stack" aria-labelledby="ai-heading">
            <h2 id="ai-heading">AI service usage</h2>
            <div className="metric-grid">
              <MetricCard label="AI jobs" value={formatNumber(stats.ai.jobs.total)} />
              <MetricCard
                label="AI jobs in period"
                value={formatNumber(stats.ai.jobs.inWindow)}
                hint={periodLabel}
              />
              <MetricCard
                label="Requests to the model"
                value={formatNumber(stats.ai.interactions.total)}
                hint={periodLabel}
              />
              <MetricCard
                label="Failure rate"
                value={formatPercent(stats.ai.interactions.failureRate)}
                hint={periodLabel}
              />
              <MetricCard
                label="Average duration"
                value={formatDuration(stats.ai.interactions.averageDurationMs)}
              />
              <MetricCard
                label="95th percentile"
                value={formatDuration(stats.ai.interactions.p95DurationMs)}
              />
            </div>
            <div className="two-column">
              <div className="card">
                <h3>AI jobs by status</h3>
                <BarList
                  items={Object.entries(stats.ai.jobs.byStatus).map(([key, value]) => ({
                    key,
                    label: JOB_STATUS_LABELS[key] ?? key,
                    value
                  }))}
                />
              </div>
              <div className="card">
                <h3>Requests by task</h3>
                <BarList
                  items={Object.entries(stats.ai.interactions.byTaskType)
                    .map(([key, value]) => ({ key, label: taskLabel(key), value }))
                    .sort((a, b) => b.value - a.value)}
                  emptyText="No AI requests in this period."
                />
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
