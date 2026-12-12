import { useState } from 'react';
import { FiUsers } from 'react-icons/fi';
import { useSearchParams } from 'react-router-dom';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import { formatDateTime, formatNumber } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { ROLE_CHANGE_LABELS, ROLE_CHANGE_TONES } from '../constants.js';
import DateRangeFields from '../components/DateRangeFields.jsx';
import StatusChip from '../components/StatusChip.jsx';

const PAGE_SIZE = 25;

export default function RoleChangeHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const targetId = searchParams.get('targetId') ?? '';
  const [category, setCategory] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);

  const { data, loading, error } = useApiResource(
    (signal) =>
      adminApi.listRoleChanges(
        {
          page,
          limit: PAGE_SIZE,
          targetId: targetId || undefined,
          category: category || undefined,
          from: range.from || undefined,
          to: range.to || undefined
        },
        signal
      ),
    [page, targetId, category, range.from, range.to]
  );

  const clearTarget = () => {
    setSearchParams({}, { replace: true });
    setPage(1);
  };

  const targetName = data?.changes.find((change) => change.target?.fullName)?.target.fullName;

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Promotion and demotion records</h1>
      </div>

      {targetId && (
        <div className="notice-banner filter-banner" role="status">
          <span>Showing the records of {targetName ?? 'one account'} only.</span>
          <button className="btn btn-secondary btn-sm" type="button" onClick={clearTarget}>
            <FiUsers aria-hidden="true" />
            Show everyone
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field-sm">
            <label htmlFor="change-category">Type</label>
            <select
              id="change-category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All changes</option>
              {Object.entries(ROLE_CHANGE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <DateRangeFields
            idPrefix="change"
            from={range.from}
            to={range.to}
            onChange={(next) => {
              setRange(next);
              setPage(1);
            }}
          />
        </div>
        {data && <p className="muted">{data.total === 1 ? '1 record' : `${formatNumber(data.total)} records`}</p>}
      </div>

      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !data && <p className="muted">Loading records...</p>}

      {data && data.changes.length === 0 && (
        <EmptyState title="No records found">
          Role changes appear here after the Super Admin promotes, demotes or reassigns a user.
        </EmptyState>
      )}

      {data && data.changes.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Type</th>
                <th scope="col">User</th>
                <th scope="col">Change</th>
                <th scope="col">Changed by</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {data.changes.map((change) => (
                <tr key={change.id}>
                  <td>{formatDateTime(change.createdAt)}</td>
                  <td>
                    <StatusChip tone={ROLE_CHANGE_TONES[change.category] ?? 'neutral'}>
                      {ROLE_CHANGE_LABELS[change.category] ?? 'Role change'}
                    </StatusChip>
                  </td>
                  <td>
                    <span className="cell-title">{change.target.fullName ?? 'Unknown user'}</span>
                    {change.target.email && <p className="muted cell-sub">{change.target.email}</p>}
                  </td>
                  <td>
                    {ROLE_LABELS[change.previousRole] ?? change.previousRole ?? '-'}
                    <span aria-hidden="true"> &rarr; </span>
                    <span className="visually-hidden"> to </span>
                    {ROLE_LABELS[change.newRole] ?? change.newRole ?? '-'}
                  </td>
                  <td>{change.actor?.fullName ?? <span className="muted">Unknown</span>}</td>
                  <td>{change.reason ?? <span className="muted">No reason given</span>}</td>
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
          label="Record pages"
          onChange={setPage}
        />
      )}
    </div>
  );
}
