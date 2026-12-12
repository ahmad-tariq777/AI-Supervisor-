import { Link } from 'react-router-dom';
import { FiUsers } from 'react-icons/fi';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES, ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import { formatNumber, formatRelativeTime } from '../../../../shared/utils/format.js';
import * as adminApi from '../../admin/api/adminApi.js';
import { ROLE_CHANGE_LABELS, ROLE_CHANGE_TONES, actionLabel } from '../../admin/constants.js';
import HealthBadge from '../../admin/components/HealthBadge.jsx';
import MetricCard from '../../admin/components/MetricCard.jsx';
import StatusChip from '../../admin/components/StatusChip.jsx';
import QuickLinks from '../components/QuickLinks.jsx';

const RECENT_LIMIT = 5;

const LINKS = [
  { to: '/admin/users', title: 'Users', description: 'Search users, activate accounts and assign roles.' },
  { to: '/admin/sub-admins', title: 'Sub Admins', description: 'Promote or demote Sub Admins and review their activity.' },
  { to: '/admin/oversight', title: 'Oversight', description: 'Read-only inspection of projects and teams.' },
  { to: '/admin/audit', title: 'Audit log', description: 'Every recorded account, role and configuration change.' },
  { to: '/admin/statistics', title: 'Statistics', description: 'Usage, completion and AI service figures.' },
  { to: '/admin/ai-status', title: 'AI service status', description: 'Availability, queue and recent errors.' }
];

export default function SuperAdminDashboard() {
  const { user } = useAuth();
  const stats = useApiResource((signal) => adminApi.getStats({ windowDays: 30 }, signal), []);
  const health = useApiResource((signal) => adminApi.getHealth(signal), []);
  const changes = useApiResource(
    (signal) => adminApi.listRoleChanges({ page: 1, limit: RECENT_LIMIT }, signal),
    []
  );
  const audit = useApiResource(
    (signal) => adminApi.listAudit({ page: 1, limit: RECENT_LIMIT }, signal),
    []
  );

  const firstName = user.fullName.split(' ')[0];
  const value = (read) => (stats.data ? read(stats.data) : '-');

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Welcome, {firstName}</h1>
        <Link className="btn btn-primary" to="/admin/users">
          <FiUsers aria-hidden="true" />
          Manage users
        </Link>
      </div>

      <section className="page-stack" aria-labelledby="people-heading">
        <h2 id="people-heading">People and projects</h2>
        <ErrorBanner message={stats.error ? messageForError(stats.error) : ''} />
        {stats.loading && !stats.data && <p className="muted">Loading statistics...</p>}
        <div className="metric-grid">
          <MetricCard label="Registered users" value={value((s) => formatNumber(s.users.total))} />
          <MetricCard
            label="Active accounts"
            value={value((s) => formatNumber(s.users.active))}
            hint={stats.data ? `${formatNumber(stats.data.users.inactive)} deactivated` : undefined}
          />
          <MetricCard
            label="Sub Admins"
            value={value((s) => formatNumber(s.users.byRole[ROLES.SUB_ADMIN] ?? 0))}
          />
          <MetricCard label="Active projects" value={value((s) => formatNumber(s.projects.active))} />
          <MetricCard
            label="Completed projects"
            value={value((s) => formatNumber(s.projects.completed))}
          />
          <div className="card metric">
            <p className="metric-label">Platform health</p>
            <p className="metric-value metric-value-text">
              {health.data ? <HealthBadge status={health.data.status} /> : '-'}
            </p>
            <p className="muted metric-hint">
              <Link to="/admin/ai-status">AI service status</Link>
            </p>
          </div>
        </div>
      </section>

      <div className="two-column">
        <section className="card" aria-labelledby="changes-heading">
          <div className="page-header">
            <h2 id="changes-heading">Recent role changes</h2>
            <Link to="/admin/role-changes">View all</Link>
          </div>
          <ErrorBanner message={changes.error ? messageForError(changes.error) : ''} />
          {changes.loading && !changes.data && <p className="muted">Loading...</p>}
          {changes.data && changes.data.changes.length === 0 && (
            <p className="muted">No role changes recorded yet.</p>
          )}
          {changes.data && changes.data.changes.length > 0 && (
            <ul className="activity-list">
              {changes.data.changes.map((change) => (
                <li key={change.id}>
                  <div>
                    <StatusChip tone={ROLE_CHANGE_TONES[change.category] ?? 'neutral'}>
                      {ROLE_CHANGE_LABELS[change.category] ?? 'Role change'}
                    </StatusChip>
                    <p className="activity-text">
                      {change.target.fullName ?? 'Unknown user'}:{' '}
                      {ROLE_LABELS[change.previousRole] ?? change.previousRole ?? '-'} to{' '}
                      {ROLE_LABELS[change.newRole] ?? change.newRole ?? '-'}
                    </p>
                  </div>
                  <span className="muted activity-time">{formatRelativeTime(change.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="audit-heading">
          <div className="page-header">
            <h2 id="audit-heading">Recent activity</h2>
            <Link to="/admin/audit">View all</Link>
          </div>
          <ErrorBanner message={audit.error ? messageForError(audit.error) : ''} />
          {audit.loading && !audit.data && <p className="muted">Loading...</p>}
          {audit.data && audit.data.entries.length === 0 && (
            <p className="muted">No activity recorded yet.</p>
          )}
          {audit.data && audit.data.entries.length > 0 && (
            <ul className="activity-list">
              {audit.data.entries.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <p className="activity-text">{actionLabel(entry.action)}</p>
                    <p className="muted activity-sub">
                      {entry.actor?.fullName ?? 'Not signed in'}
                      {entry.outcome === 'failure' && ' (failed)'}
                    </p>
                  </div>
                  <span className="muted activity-time">{formatRelativeTime(entry.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="page-stack" aria-labelledby="links-heading">
        <h2 id="links-heading">Administration</h2>
        <QuickLinks items={LINKS} />
      </section>
    </div>
  );
}
