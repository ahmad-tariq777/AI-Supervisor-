import { useState } from 'react';
import { FiActivity, FiRepeat, FiUserCheck, FiUserX } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../shared/context/AuthContext.jsx';
import useApiResource from '../../../../shared/hooks/useApiResource.js';
import useDebouncedValue from '../../../../shared/hooks/useDebouncedValue.js';
import { messageForError } from '../../../../shared/api/errorMessages.js';
import { ROLES, ROLE_LABELS } from '../../../../shared/router/roleHome.js';
import EmptyState from '../../../../shared/components/common/EmptyState.jsx';
import ErrorBanner from '../../../../shared/components/common/ErrorBanner.jsx';
import Pagination from '../../../../shared/components/common/Pagination.jsx';
import { formatDate } from '../../../../shared/utils/format.js';
import * as adminApi from '../api/adminApi.js';
import { ASSIGNABLE_ROLES } from '../constants.js';
import StatusChip from '../components/StatusChip.jsx';
import { RoleChangeDialog, StatusChangeDialog } from '../components/UserActionDialogs.jsx';

const PAGE_SIZE = 15;

export default function UserManagementPage() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const { data, loading, error, reload } = useApiResource(
    (signal) =>
      adminApi.listUsers(
        {
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          role: role || undefined,
          isActive: status || undefined
        },
        signal
      ),
    [page, debouncedSearch, role, status]
  );

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const closeDialog = () => setDialog(null);

  const handleChanged = (_updated, message) => {
    setDialog(null);
    setNotice(message);
    reload();
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1>Users</h1>
      </div>

      <div className="toolbar">
        <div className="toolbar-fields">
          <div className="form-field toolbar-field">
            <label htmlFor="user-search">Search by name or email</label>
            <input
              id="user-search"
              type="search"
              value={search}
              maxLength={100}
              onChange={changeFilter(setSearch)}
            />
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="user-role">Role</label>
            <select id="user-role" value={role} onChange={changeFilter(setRole)}>
              <option value="">All roles</option>
              {Object.values(ROLES).map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field toolbar-field-sm">
            <label htmlFor="user-status">Status</label>
            <select id="user-status" value={status} onChange={changeFilter(setStatus)}>
              <option value="">All accounts</option>
              <option value="true">Active</option>
              <option value="false">Deactivated</option>
            </select>
          </div>
        </div>
        {data && <p className="muted">{data.total === 1 ? '1 user' : `${data.total} users`}</p>}
      </div>

      {notice && (
        <div className="notice-banner" role="status">
          {notice}
        </div>
      )}
      <ErrorBanner message={error ? messageForError(error) : ''} />
      {loading && !data && <p className="muted">Loading users...</p>}

      {data && data.users.length === 0 && (
        <EmptyState title="No users found">Try a different search or filter.</EmptyState>
      )}

      {data && data.users.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">User</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Joined</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((row) => {
                const isSelf = row.id === me.id;
                const isProtected = row.role === ROLES.SUPER_ADMIN;
                const manageable = !isSelf && !isProtected;
                return (
                  <tr key={row.id}>
                    <td>
                      <span className="cell-title">{row.fullName}</span>
                      {isSelf && <span className="muted"> (you)</span>}
                      <p className="muted cell-sub">{row.email}</p>
                    </td>
                    <td>
                      <span className="chip chip-role">{ROLE_LABELS[row.role] ?? row.role}</span>
                    </td>
                    <td>
                      <StatusChip tone={row.isActive ? 'success' : 'danger'}>
                        {row.isActive ? 'Active' : 'Deactivated'}
                      </StatusChip>
                    </td>
                    <td>{formatDate(row.createdAt)}</td>
                    <td>
                      <div className="row-actions">
                        <Link
                          className="btn btn-ghost btn-sm"
                          to={`/admin/audit?actorId=${encodeURIComponent(row.id)}`}
                        >
                          <FiActivity aria-hidden="true" />
                          Activity
                        </Link>
                        {manageable && (
                          <>
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => setDialog({ type: 'role', user: row })}
                            >
                              <FiRepeat aria-hidden="true" />
                              Change role
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => setDialog({ type: 'status', user: row })}
                            >
                              {row.isActive ? <FiUserX aria-hidden="true" /> : <FiUserCheck aria-hidden="true" />}
                              {row.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
                        )}
                        {!manageable && (
                          <span className="muted">{isSelf ? 'Your account' : 'Protected'}</span>
                        )}
                      </div>
                    </td>
                  </tr>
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
          label="User pages"
          onChange={setPage}
        />
      )}

      {dialog?.type === 'status' && (
        <StatusChangeDialog user={dialog.user} onCancel={closeDialog} onChanged={handleChanged} />
      )}
      {dialog?.type === 'role' && (
        <RoleChangeDialog
          user={dialog.user}
          roles={ASSIGNABLE_ROLES.filter((value) => value !== dialog.user.role)}
          title="Change role"
          onCancel={closeDialog}
          onChanged={handleChanged}
        />
      )}
    </div>
  );
}
