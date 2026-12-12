import { Fragment, useState } from 'react';
import { FiChevronDown, FiChevronUp, FiUsers } from 'react-icons/fi';
import { useSearchParams } from 'react-router-dom';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES, ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import { formatDateTime, formatNumber } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { AUDIT_ACTION_OPTIONS, AUDIT_OUTCOME_LABELS, actionLabel } from '../constants.js';
import DateRangeFields from '../components/DateRangeFields.jsx';
import StatusChip from '../components/StatusChip.jsx';

const PAGE_SIZE = 25;

export default function AuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const actorId = searchParams.get('actorId') ?? '';
  const [action, setAction] = useState('');
  const [actorRole, setActorRole] = useState('');
  const [outcome, setOutcome] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const { data, loading, error } = useApiResource(
    (signal) =>
      adminApi.listAudit(
        {
          page,
          limit: PAGE_SIZE,
          actorId: actorId || undefined,
          actorRole: actorRole || undefined,
          action: action || undefined,
          outcome: outcome || undefined,
          from: range.from || undefined,
          to: range.to || undefined
        },
        signal
      ),
    [page, actorId, actorRole, action, outcome, range.from, range.to]
  );

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const clearActor = () => {
    setSearchParams({}, { replace: true });
    setPage(1);
  };

  const actorName = data?.entries.find((entry) => entry.actor?.fullName)?.actor.fullName;

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Audit log</h1>
      </div>

      {actorId && (
        <div className="notice-banner filter-banner" role="status">
          <span>Showing activity of {actorName ?? 'one account'} only.</span>
          <button className="btn btn-secondary btn-sm" type="button" onClick={clearActor}>
            <FiUsers aria-hidden="true" />
            Show everyone
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field-sm">
            <label htmlFor="audit-action">Action</label>
            <select id="audit-action" value={action} onChange={changeFilter(setAction)}>
              <option value="">All actions</option>
              {AUDIT_ACTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="audit-role">Actor role</label>
            <select id="audit-role" value={actorRole} onChange={changeFilter(setActorRole)}>
              <option value="">All roles</option>
              {Object.values(ROLES).map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="audit-outcome">Outcome</label>
            <select id="audit-outcome" value={outcome} onChange={changeFilter(setOutcome)}>
              <option value="">All outcomes</option>
              {Object.entries(AUDIT_OUTCOME_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <DateRangeFields
            idPrefix="audit"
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
      {loading && !data && <p className="muted">Loading the audit log...</p>}

      {data && data.entries.length === 0 && (
        <EmptyState title="No entries found">No recorded actions match these filters.</EmptyState>
      )}

      {data && data.entries.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Actor</th>
                <th scope="col">Action</th>
                <th scope="col">Target</th>
                <th scope="col">Outcome</th>
                <th scope="col">
                  <span className="visually-hidden">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry) => {
                const open = openId === entry.id;
                return (
                  <Fragment key={entry.id}>
                    <tr>
                      <td>{formatDateTime(entry.createdAt)}</td>
                      <td>
                        {entry.actor ? (
                          <>
                            <span className="cell-title">{entry.actor.fullName ?? 'Unknown user'}</span>
                            <p className="muted cell-sub">
                              {ROLE_LABELS[entry.actorRole] ?? entry.actorRole ?? 'No role'}
                            </p>
                          </>
                        ) : (
                          <span className="muted">Not signed in</span>
                        )}
                      </td>
                      <td>
                        <span className="cell-title">{actionLabel(entry.action)}</span>
                        <p className="muted cell-sub mono">{entry.action}</p>
                      </td>
                      <td>
                        {entry.targetType ? (
                          <>
                            <span>{entry.targetType}</span>
                            {entry.targetId && (
                              <p className="muted cell-sub mono truncate">{entry.targetId}</p>
                            )}
                          </>
                        ) : (
                          <span className="muted">-</span>
                        )}
                      </td>
                      <td>
                        <StatusChip tone={entry.outcome === 'success' ? 'success' : 'danger'}>
                          {AUDIT_OUTCOME_LABELS[entry.outcome] ?? entry.outcome}
                        </StatusChip>
                        {entry.statusCode && <p className="muted cell-sub">HTTP {entry.statusCode}</p>}
                      </td>
                      <td>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          aria-expanded={open}
                          onClick={() => setOpenId(open ? null : entry.id)}
                        >
                          {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
                          {open ? 'Hide' : 'Details'}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="row-detail">
                        <td colSpan={6}>
                          <dl className="detail-list detail-list-compact">
                            <div>
                              <dt>Request ID</dt>
                              <dd className="mono">{entry.requestId ?? '-'}</dd>
                            </div>
                            <div>
                              <dt>IP address</dt>
                              <dd className="mono">{entry.ipAddress ?? '-'}</dd>
                            </div>
                            <div>
                              <dt>Project ID</dt>
                              <dd className="mono">{entry.projectId ?? '-'}</dd>
                            </div>
                          </dl>
                          {Object.keys(entry.metadata).length > 0 && (
                            <>
                              <p className="detail-label">Recorded details</p>
                              <pre className="code-block">{JSON.stringify(entry.metadata, null, 2)}</pre>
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
          label="Audit log pages"
          onChange={setPage}
        />
      )}
    </div>
  );
}
