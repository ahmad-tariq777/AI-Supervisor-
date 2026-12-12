import { Link } from 'react-router-dom';
import { FiActivity } from 'react-icons/fi';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import { formatDateTime, formatNumber, formatPercent } from '../../../../shared/utils/format.js';
import * as adminApi from '../../admin/api/adminApi.js';
import HealthBadge from '../../admin/components/HealthBadge.jsx';
import MetricCard from '../../admin/components/MetricCard.jsx';
import QuickLinks from '../components/QuickLinks.jsx';

const LINKS = [
  { to: '/admin/projects', title: 'All projects', description: 'Monitor project stages, supervisors and teams.' },
  { to: '/admin/ai-config', title: 'AI configuration', description: 'Ollama connection, model and retrieval settings.' },
  { to: '/admin/ai-status', title: 'AI service status', description: 'Availability, queue, errors and performance.' },
  { to: '/admin/settings', title: 'System settings', description: 'Supervisor approval and notification settings.' },
  { to: '/admin/logs-health', title: 'Logs and health', description: 'Database, backend and AI service health, and the AI log.' },
  { to: '/admin/statistics', title: 'Statistics', description: 'Usage, completion and AI service figures.' }
];

export default function SubAdminDashboard() {
  const { user } = useAuth();
  const health = useApiResource((signal) => adminApi.getHealth(signal), []);
  const stats = useApiResource((signal) => adminApi.getStats({ windowDays: 30 }, signal), []);

  const firstName = user.fullName.split(' ')[0];
  const checks = health.data?.checks;
  const value = (read) => (stats.data ? read(stats.data) : '-');

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Welcome, {firstName}</h1>
        <Link className="btn btn-secondary" to="/admin/logs-health">
          <FiActivity aria-hidden="true" />
          Full health report
        </Link>
      </div>

      <section className="page-stack" aria-labelledby="platform-heading">
        <h2 id="platform-heading">Platform status</h2>
        <ErrorBanner message={health.error ? messageForError(health.error) : ''} />
        {health.loading && !health.data && <p className="muted">Checking the platform...</p>}
        {health.data && (
          <div className="metric-grid">
            <div className="card metric">
              <p className="metric-label">Overall</p>
              <p className="metric-value metric-value-text">
                <HealthBadge status={health.data.status} />
              </p>
              <p className="muted metric-hint">Checked {formatDateTime(health.data.checkedAt)}</p>
            </div>
            <div className="card metric">
              <p className="metric-label">Database</p>
              <p className="metric-value metric-value-text">
                <HealthBadge status={checks.database.status} />
              </p>
            </div>
            <div className="card metric">
              <p className="metric-label">Backend</p>
              <p className="metric-value metric-value-text">
                <HealthBadge status={checks.backend.status} />
              </p>
            </div>
            <div className="card metric">
              <p className="metric-label">AI service</p>
              <p className="metric-value metric-value-text">
                <HealthBadge status={checks.aiService.status} />
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="page-stack" aria-labelledby="usage-heading">
        <h2 id="usage-heading">Usage</h2>
        <ErrorBanner message={stats.error ? messageForError(stats.error) : ''} />
        {stats.loading && !stats.data && <p className="muted">Loading statistics...</p>}
        <div className="metric-grid">
          <MetricCard label="Registered students" value={value((s) => formatNumber(s.users.students))} />
          <MetricCard label="Active projects" value={value((s) => formatNumber(s.projects.active))} />
          <MetricCard
            label="Completed projects"
            value={value((s) => formatNumber(s.projects.completed))}
            hint={stats.data ? `${formatPercent(stats.data.projects.completionRate)} completion rate` : undefined}
          />
          <MetricCard
            label="AI failure rate"
            value={value((s) => formatPercent(s.ai.interactions.failureRate))}
            hint="Last 30 days"
          />
        </div>
      </section>

      <section className="page-stack" aria-labelledby="links-heading">
        <h2 id="links-heading">Platform operations</h2>
        <QuickLinks items={LINKS} />
      </section>
    </div>
  );
}
