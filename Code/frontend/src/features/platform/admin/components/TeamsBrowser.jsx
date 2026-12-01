import { useState } from 'react';
import { Link } from 'react-router-dom';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { formatDate } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';

const PAGE_SIZE = 12;

export default function TeamsBrowser() {
  const [page, setPage] = useState(1);
  const { data, loading, error } = useApiResource(
    (signal) => adminApi.listOversightTeams({ page, limit: PAGE_SIZE }, signal),
    [page]
  );

  return (
    <div className="page-stack">
      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !data && <p className="muted">Loading teams...</p>}

      {data && data.teams.length === 0 && (
        <EmptyState title="No teams yet">Teams appear here once team projects start inviting members.</EmptyState>
      )}

      {data && data.teams.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Team Leader</th>
                <th scope="col">Members</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {data.teams.map((team) => (
                <tr key={team.id}>
                  <td>
                    {team.project.title ? (
                      <Link to={`/projects/${team.project.id}`}>{team.project.title}</Link>
                    ) : (
                      <span className="muted">Unknown project</span>
                    )}
                    {team.project.stage && <p className="muted cell-sub">{team.project.stage}</p>}
                  </td>
                  <td>{team.leader?.fullName ?? <span className="muted">Unknown</span>}</td>
                  <td>
                    <span className="cell-title">{team.memberCount}</span>
                    <p className="muted cell-sub">
                      {team.members.map((member) => member.fullName ?? 'Unknown user').join(', ')}
                    </p>
                  </td>
                  <td>{formatDate(team.createdAt)}</td>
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
          label="Team pages"
          onChange={setPage}
        />
      )}
    </div>
  );
}
