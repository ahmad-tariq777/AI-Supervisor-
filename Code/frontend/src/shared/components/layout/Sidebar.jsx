import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { navItemsForRole } from '../../router/navigation.js';
import Brand from './Brand.jsx';

export default function Sidebar({ open, onNavigate }) {
  const { user } = useAuth();
  if (!user) return null;

  const items = navItemsForRole(user.role);

  return (
    <aside id="app-sidebar" className={open ? 'sidebar sidebar-open' : 'sidebar'}>
      <Brand onClick={onNavigate} />
      <nav aria-label="Main">
        <ul className="sidebar-list">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className="sidebar-link" onClick={onNavigate}>
                  <Icon aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
