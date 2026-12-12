import { Link } from 'react-router-dom';
import { FiFolder } from 'react-icons/fi';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import { formatNumber } from '../../../../shared/utils/format.js';
import MetricCard from '../../admin/components/MetricCard.jsx';
import * as projectsApi from '../../projects/api/projectsApi.js';
import ProjectCard from '../../projects/components/ProjectCard.jsx';

const RECENT_LIMIT = 6;
const EXECUTION = 'Execution';
const COMPLETION_REVIEW = 'Completion Review';

async function loadOverview(signal) {
  const [recent, execution, review] = await Promise.all([
    projectsApi.listProjects({ page: 1, limit: RECENT_LIMIT }, signal),
    projectsApi.listProjects({ page: 1, limit: 1, stage: EXECUTION }, signal),
    projectsApi.listProjects({ page: 1, limit: 1, stage: COMPLETION_REVIEW }, signal)
  ]);
  return { recent, executionTotal: execution.total, reviewTotal: review.total };
}

export default function SupervisorDashboard() {
  const { user } = useAuth();
  const { data, loading, error } = useApiResource(loadOverview, []);

  const firstName = user.fullName.split(' ')[0];
  const value = (count) => (data ? formatNumber(count) : '-');

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Welcome, {firstName}</h1>
        <Link className="btn btn-secondary" to="/projects">
          <FiFolder aria-hidden="true" />
          Assigned projects
        </Link>
      </div>

      <div className="metric-grid">
        <MetricCard label="Assigned projects" value={value(data?.recent.total)} />
        <MetricCard label="In execution" value={value(data?.executionTotal)} />
        <MetricCard
          label="Waiting for completion review"
          value={value(data?.reviewTotal)}
        />
      </div>

      <section aria-labelledby="assigned-heading" className="page-stack">
        <div className="page-header">
          <h2 id="assigned-heading">Recently assigned</h2>
          {data && data.recent.total > RECENT_LIMIT && <Link to="/projects">View all</Link>}
        </div>

        <ErrorBanner message={error ? messageForError(error) : ''} />
        {loading && !data && <p className="muted">Loading projects...</p>}

        {data && data.recent.projects.length === 0 && (
          <EmptyState title="No projects assigned yet">
            Projects appear here once they are assigned to you for supervision.
          </EmptyState>
        )}

        {data && data.recent.projects.length > 0 && (
          <div className="project-grid">
            {data.recent.projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
