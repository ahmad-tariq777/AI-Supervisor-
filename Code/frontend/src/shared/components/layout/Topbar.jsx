import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import useTheme from '../../hooks/useTheme.js';
import { ROLE_LABELS } from '../../router/roleHome.js';
import NotificationBell from '../../../features/platform/notifications/components/NotificationBell.jsx';
import Brand from './Brand.jsx';

export default function Topbar({ menuOpen, onToggleMenu }) {
  const { status, user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const authenticated = status === 'authenticated';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <div className="topbar-start">
        {authenticated && (
          <button
            className="menu-toggle"
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
            aria-controls="app-sidebar"
            onClick={onToggleMenu}
          >
            <span aria-hidden="true">&#9776;</span>
          </button>
        )}
        <Brand className={authenticated ? 'brand brand-compact' : 'brand'} />
      </div>
      <nav className="topbar-user" aria-label="Account">
        <button className="btn btn-quiet" type="button" onClick={toggleTheme}>
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
        {authenticated && (
          <>
            <NotificationBell />
            <Link to="/profile" className="topbar-name">
              {user.fullName}
            </Link>
            <span className="role-chip">{ROLE_LABELS[user.role] ?? user.role}</span>
            <button className="btn btn-secondary" type="button" onClick={handleLogout}>
              Sign out
            </button>
          </>
        )}
        {status === 'anonymous' && (
          <>
            <Link to="/login" className="topbar-link">
              Sign in
            </Link>
            <Link to="/register" className="topbar-link">
              Register
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
