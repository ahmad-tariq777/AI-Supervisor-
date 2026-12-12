import { useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import useDebouncedValue from '../../../../shared/hooks/useDebouncedValue.js';
import { formatDate } from '../../../../shared/utils/format.js';
import { MODE_LABELS, STAGE_KEYS } from '../../projects/constants.js';
import * as adminApi from '../api/adminApi.js';
import ProjectDetailPanel from './ProjectDetailPanel.jsx';

const PAGE_SIZE = 12;

export default function ProjectsBrowser() {
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const [mode, setMode] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const { data, loading, error } = useApiResource(
    (signal) =>
      adminApi.listOversightProjects(
        {
          page,
          limit: PAGE_SIZE,
          stage: stage || undefined,
          mode: mode || undefined,
          search: debouncedSearch || undefined
        },
        signal
      ),
    [page, stage, mode, debouncedSearch]
  );

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field">
            <label htmlFor="project-search">Search by title</label>
            <input
              id="project-search"
              type="search"
              value={search}
              maxLength={100}
              onChange={changeFilter(setSearch)}
            />
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="project-stage">Stage</label>
            <select id="project-stage" value={stage} onChange={changeFilter(setStage)}>
              <option value="">All stages</option>
              {STAGE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="project-mode">Work mode</label>
            <select id="project-mode" value={mode} onChange={changeFilter(setMode)}>
              <option value="">All modes</option>
              {Object.entries(MODE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {data && <p className="muted">{data.total === 1 ? '1 project' : `${data.total} projects`}</p>}
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !data && <p className="muted">Loading projects...</p>}

      {data && data.projects.length === 0 && (
        <EmptyState title="No projects found">Try a different search or filter.</EmptyState>
      )}

      {data && data.projects.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Stage</th>
                <th scope="col">Mode</th>
                <th scope="col">Created by</th>
                <th scope="col">Supervisor</th>
                <th scope="col">Team</th>
                <th scope="col">Created</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.projects.map((project) => (
                <tr key={project.id} className={selectedId === project.id ? 'row-selected' : undefined}>
                  <td>
                    <span className="cell-title">{project.title}</span>
                  </td>
                  <td>
                    <span className="chip chip-stage" data-stage={project.stage}>
                      {project.stage}
                    </span>
                  </td>
                  <td>{MODE_LABELS[project.mode] ?? project.mode}</td>
                  <td>{project.creator?.fullName ?? <span className="muted">Unknown</span>}</td>
                  <td>{project.supervisor?.fullName ?? <span className="muted">Not assigned</span>}</td>
                  <td>
                    {project.team ? (
                      `${project.team.memberCount} ${project.team.memberCount === 1 ? 'member' : 'members'}`
                    ) : (
                      <span className="muted">None</span>
                    )}
                  </td>
                  <td>{formatDate(project.createdAt)}</td>
                  <td>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      aria-pressed={selectedId === project.id}
                      onClick={() => setSelectedId(selectedId === project.id ? null : project.id)}
                    >
                      {selectedId === project.id ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                      {selectedId === project.id ? 'Hide' : 'View'}
                    </button>
                  </td>
                </tr>
              ))}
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
          label="Project pages"
          onChange={setPage}
        />
      )}

      {selectedId && (
        <ProjectDetailPanel projectId={selectedId} onClose={() => setSelectedId(null)} />
      )}
    </div>
  );
}
