import { useState } from 'react';
import { FiActivity, FiArrowDownCircle, FiArrowUpCircle, FiClock, FiRepeat } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import useDebouncedValue from '../../../../shared/hooks/useDebouncedValue.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES, ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import * as adminApi from '../api/adminApi.js';
import { DEMOTION_ROLES, SUB_ADMIN_CAN, SUB_ADMIN_CANNOT } from '../constants.js';
import StatusChip from '../components/StatusChip.jsx';
import { RoleChangeDialog } from '../components/UserActionDialogs.jsx';

const PAGE_SIZE = 10;
const CANDIDATE_LIMIT = 10;

export default function SubAdminManagementPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const subAdmins = useApiResource(
    (signal) =>
      adminApi.listUsers({ page, limit: PAGE_SIZE, role: ROLES.SUB_ADMIN }, signal),
    [page]
  );

  const candidates = useApiResource(
    (signal) =>
      debouncedSearch
        ? adminApi.listUsers({ page: 1, limit: CANDIDATE_LIMIT, search: debouncedSearch }, signal)
        : Promise.resolve(null),
    [debouncedSearch]
  );

  const eligible = (candidates.data?.users ?? []).filter(
    (row) => row.role !== ROLES.SUB_ADMIN && row.role !== ROLES.SUPER_ADMIN
  );

  const handleChanged = (_updated, message) => {
    setDialog(null);
    setNotice(message);
    subAdmins.reload();
    candidates.reload();
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Sub Admins</h1>
        <Link className="btn btn-secondary" to="/admin/role-changes">
          <FiRepeat aria-hidden="true" />
          Promotion and demotion records
        </Link>
      </div>

      {notice && (
        <div className="notice-banner" role="status">
          {notice}
        </div>
      )}

      <section className="card" aria-labelledby="current-heading">
        <h2 id="current-heading">Current Sub Admins</h2>
        <ErrorBanner message={subAdmins.error ? messageForError(subAdmins.error) : ''} />
        {subAdmins.loading && !subAdmins.data && <p className="muted">Loading Sub Admins...</p>}

        {subAdmins.data && subAdmins.data.users.length === 0 && (
          <EmptyState title="No Sub Admins yet">
            Promote a registered user below to create the first one.
          </EmptyState>
        )}

        {subAdmins.data && subAdmins.data.users.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Sub Admin</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {subAdmins.data.users.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="cell-title">{row.fullName}</span>
                      <p className="muted cell-sub">{row.email}</p>
                    </td>
                    <td>
                      <StatusChip tone={row.isActive ? 'success' : 'danger'}>
                        {row.isActive ? 'Active' : 'Deactivated'}
                      </StatusChip>
                    </td>
                    <td>
                      <div className="row-actions">
                        <Link
                          className="btn btn-ghost btn-sm"
                          to={`/admin/audit?actorId=${encodeURIComponent(row.id)}`}
                        >
                          <FiActivity aria-hidden="true" />
                          Activity
                        </Link>
                        <Link
                          className="btn btn-ghost btn-sm"
                          to={`/admin/role-changes?targetId=${encodeURIComponent(row.id)}`}
                        >
                          <FiClock aria-hidden="true" />
                          History
                        </Link>
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => setDialog({ type: 'demote', user: row })}
                        >
                          <FiArrowDownCircle aria-hidden="true" />
                          Demote
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subAdmins.data && (
          <Pagination
            page={page}
            total={subAdmins.data.total}
            limit={subAdmins.data.limit}
            loading={subAdmins.loading}
            label="Sub Admin pages"
            onChange={setPage}
          />
        )}
      </section>

      <section className="card" aria-labelledby="promote-heading">
        <h2 id="promote-heading">Promote a registered user</h2>
        <div className="form-field">
          <label htmlFor="candidate-search">Search by name or email</label>
          <input
            id="candidate-search"
            type="search"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <ErrorBanner message={candidates.error ? messageForError(candidates.error) : ''} />

        {!debouncedSearch && (
          <p className="muted">Search for a student or supervisor to promote them to Sub Admin.</p>
        )}
        {debouncedSearch && candidates.loading && !candidates.data && (
          <p className="muted">Searching...</p>
        )}
        {debouncedSearch && candidates.data && eligible.length === 0 && (
          <p className="muted">No matching users can be promoted.</p>
        )}

        {eligible.length > 0 && (
          <ul className="member-list">
            {eligible.map((row) => (
              <li key={row.id}>
                <span>
                  <span className="cell-title">{row.fullName}</span>
                  <span className="muted cell-sub">
                    {row.email} &middot; {ROLE_LABELS[row.role] ?? row.role}
                  </span>
                </span>
                {row.isActive ? (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setDialog({ type: 'promote', user: row })}
                  >
                    <FiArrowUpCircle aria-hidden="true" />
                    Promote to Sub Admin
                  </button>
                ) : (
                  <StatusChip tone="danger">Deactivated</StatusChip>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="privileges-heading">
        <h2 id="privileges-heading">Sub Admin privileges</h2>
        <div className="two-column">
          <div>
            <h3>A Sub Admin can</h3>
            <ul className="plain-list">
              {SUB_ADMIN_CAN.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>A Sub Admin cannot</h3>
            <ul className="plain-list">
              {SUB_ADMIN_CANNOT.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {dialog?.type === 'promote' && (
        <RoleChangeDialog
          user={dialog.user}
          roles={[ROLES.SUB_ADMIN]}
          title="Promote to Sub Admin"
          confirmLabel="Promote"
          intro={`${dialog.user.fullName} (${dialog.user.email}) will become a Sub Admin and can manage platform operations. This is recorded in the promotion and demotion records.`}
          onCancel={() => setDialog(null)}
          onChanged={handleChanged}
        />
      )}
      {dialog?.type === 'demote' && (
        <RoleChangeDialog
          user={dialog.user}
          roles={DEMOTION_ROLES}
          title="Demote Sub Admin"
          confirmLabel="Demote"
          danger
          intro={`${dialog.user.fullName} will lose Sub Admin privileges and take the role you choose. This is recorded in the promotion and demotion records.`}
          onCancel={() => setDialog(null)}
          onChanged={handleChanged}
        />
      )}
    </div>
  );
}
