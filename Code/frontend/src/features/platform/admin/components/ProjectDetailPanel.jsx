import { Link } from 'react-router-dom';
import { FiX } from 'react-icons/fi';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { formatDate } from '../../../../shared/utils/format.js';
import { MODE_LABELS } from '../../projects/constants.js';
import * as adminApi from '../api/adminApi.js';

function Person({ person }) {
  if (!person) return <span className="muted">Not assigned</span>;
  return <span>{person.fullName ?? 'Unknown user'}</span>;
}

export default function ProjectDetailPanel({ projectId, onClose }) {
  const { data: project, loading, error } = useApiResource(
    (signal) => adminApi.getOversightProject(projectId, signal),
    [projectId]
  );

  return (
    <section className="card detail-panel" aria-labelledby="project-detail-heading">
      <div className="page-header">
        <h2 id="project-detail-heading">{project ? project.title : 'Project details'}</h2>
        <button className="btn btn-ghost" type="button" onClick={onClose}>
          <FiX aria-hidden="true" />
          Close
        </button>
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !project && <p className="muted">Loading project...</p>}

      {project && (
        <>
          <div className="chip-row">
            <span className="chip">{MODE_LABELS[project.mode] ?? project.mode}</span>
            <span className="chip chip-stage" data-stage={project.stage}>
              {project.stage}
            </span>
          </div>
          {project.description && <p>{project.description}</p>}
          <dl className="detail-list">
            <div>
              <dt>Created by</dt>
              <dd>
                <Person person={project.creator} />
              </dd>
            </div>
            <div>
              <dt>Supervisor</dt>
              <dd>
                <Person person={project.supervisor} />
              </dd>
            </div>
            <div>
              <dt>Methodology</dt>
              <dd>{project.methodology ?? 'Not chosen yet'}</dd>
            </div>
            <div>
              <dt>Deadline</dt>
              <dd>{project.deadline ? formatDate(project.deadline) : 'Not set'}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(project.createdAt)}</dd>
            </div>
            <div>
              <dt>Last updated</dt>
              <dd>{formatDate(project.updatedAt)}</dd>
            </div>
          </dl>

          <h3>Team</h3>
          {!project.team && <p className="muted">No team. This project has no team members yet.</p>}
          {project.team && (
            <ul className="member-list">
              <li>
                <span>{project.team.leader?.fullName ?? 'Unknown user'}</span>
                <span className="chip chip-role">Team Leader</span>
              </li>
              {project.team.members
                .filter((member) => member.id !== project.team.leader?.id)
                .map((member) => (
                  <li key={member.id}>
                    <span>{member.fullName ?? 'Unknown user'}</span>
                    <span className="muted">
                      {member.joinedAt ? `Joined ${formatDate(member.joinedAt)}` : 'Team Member'}
                    </span>
                  </li>
                ))}
            </ul>
          )}

          <p>
            <Link to={`/projects/${project.id}`}>Open the project page</Link>
          </p>
        </>
      )}
    </section>
  );
}
