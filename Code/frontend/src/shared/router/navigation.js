import { ROLES } from './roleHome.js';
import { FiActivity, FiBarChart2, FiBell, FiCpu, FiEye, FiFileText, FiFolder, FiGrid, FiPlusCircle, FiRepeat, FiSettings, FiShield, FiSliders, FiUser, FiUsers } from 'react-icons/fi';

const ALL_ROLES = Object.freeze(Object.values(ROLES));
const ADMIN_ROLES = Object.freeze([ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN]);

export const NAV_ITEMS = Object.freeze([
  { to: '/student', icon: FiGrid, label: 'Dashboard', roles: [ROLES.STUDENT], end: true },
  { to: '/supervisor', icon: FiGrid, label: 'Dashboard', roles: [ROLES.SUPERVISOR], end: true },
  { to: '/sub-admin', icon: FiGrid, label: 'Dashboard', roles: [ROLES.SUB_ADMIN], end: true },
  { to: '/super-admin', icon: FiGrid, label: 'Dashboard', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/users', icon: FiUsers, label: 'Users', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/sub-admins', icon: FiShield, label: 'Sub Admins', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/role-changes', icon: FiRepeat, label: 'Role changes', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/audit', icon: FiFileText, label: 'Audit log', roles: [ROLES.SUPER_ADMIN], end: true },
  {
    to: '/projects', icon: FiFolder,
    label: 'Projects',
    labels: {
      [ROLES.STUDENT]: 'My projects',
      [ROLES.SUPERVISOR]: 'Assigned projects',
      [ROLES.SUPER_ADMIN]: 'All projects'
    },
    roles: [ROLES.STUDENT, ROLES.SUPERVISOR, ROLES.SUPER_ADMIN],
    end: true
  },
  { to: '/admin/projects', icon: FiFolder, label: 'All projects', roles: [ROLES.SUB_ADMIN], end: true },
  { to: '/projects/new', icon: FiPlusCircle, label: 'New project', roles: [ROLES.STUDENT], end: true },
  { to: '/admin/oversight', icon: FiEye, label: 'Oversight', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/statistics', icon: FiBarChart2, label: 'Statistics', roles: ADMIN_ROLES, end: true },
  { to: '/admin/ai-status', icon: FiCpu, label: 'AI service status', roles: ADMIN_ROLES, end: true },
  { to: '/admin/ai-config', icon: FiSliders, label: 'AI configuration', roles: ADMIN_ROLES, end: true },
  { to: '/admin/settings', icon: FiSettings, label: 'System settings', roles: ADMIN_ROLES, end: true },
  { to: '/admin/logs-health', icon: FiActivity, label: 'Logs and health', roles: ADMIN_ROLES, end: true },
  { to: '/notifications', icon: FiBell, label: 'Notifications', roles: ALL_ROLES, end: true },
  { to: '/profile', icon: FiUser, label: 'Profile', roles: ALL_ROLES, end: true }
]);

export function navItemsForRole(role) {
  return NAV_ITEMS.filter((item) => item.roles.includes(role)).map((item) => ({
    to: item.to,
    end: item.end,
    icon: item.icon,
    label: item.labels?.[role] ?? item.label
  }));
}
