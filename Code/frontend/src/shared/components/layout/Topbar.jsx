import { Link, useNavigate } from 'react-router-dom';
import { FiLogIn, FiLogOut, FiMenu, FiMoon, FiSun, FiUser, FiUserPlus, FiX } from 'react-icons/fi';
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
            {menuOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
          </button>
        )}
        <Brand className={authenticated ? 'brand brand-compact' : 'brand'} />
      </div>
      <nav className="topbar-user" aria-label="Account">
        <button
          className="btn btn-ghost"
          type="button"
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
          <span className="topbar-text">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
        </button>
        {authenticated && (
          <>
            <NotificationBell />
            <Link to="/profile" className="topbar-name">
              <FiUser aria-hidden="true" />
              {user.fullName}
            </Link>
            <span className="role-chip">{ROLE_LABELS[user.role] ?? user.role}</span>
            <button
              className="btn btn-secondary"
              type="button"
              aria-label="Sign out"
              onClick={handleLogout}
            >
              <FiLogOut aria-hidden="true" />
              <span className="topbar-text">Sign out</span>
            </button>
          </>
        )}
        {status === 'anonymous' && (
          <>
            <Link to="/login" className="topbar-link">
              <FiLogIn aria-hidden="true" />
              Sign in
            </Link>
            <Link to="/register" className="topbar-link">
              <FiUserPlus aria-hidden="true" />
              Register
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
