import { ROLES } from './roleHome.js';

const ALL_ROLES = Object.freeze(Object.values(ROLES));
const ADMIN_ROLES = Object.freeze([ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN]);

export const NAV_ITEMS = Object.freeze([
  { to: '/student', label: 'Dashboard', roles: [ROLES.STUDENT], end: true },
  { to: '/supervisor', label: 'Dashboard', roles: [ROLES.SUPERVISOR], end: true },
  { to: '/sub-admin', label: 'Dashboard', roles: [ROLES.SUB_ADMIN], end: true },
  { to: '/super-admin', label: 'Dashboard', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/users', label: 'Users', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/sub-admins', label: 'Sub Admins', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/role-changes', label: 'Role changes', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/audit', label: 'Audit log', roles: [ROLES.SUPER_ADMIN], end: true },
  {
    to: '/projects',
    label: 'Projects',
    labels: {
      [ROLES.STUDENT]: 'My projects',
      [ROLES.SUPERVISOR]: 'Assigned projects',
      [ROLES.SUPER_ADMIN]: 'All projects'
    },
    roles: [ROLES.STUDENT, ROLES.SUPERVISOR, ROLES.SUPER_ADMIN],
    end: true
  },
  { to: '/admin/projects', label: 'All projects', roles: [ROLES.SUB_ADMIN], end: true },
  { to: '/projects/new', label: 'New project', roles: [ROLES.STUDENT], end: true },
  { to: '/admin/oversight', label: 'Oversight', roles: [ROLES.SUPER_ADMIN], end: true },
  { to: '/admin/statistics', label: 'Statistics', roles: ADMIN_ROLES, end: true },
  { to: '/admin/ai-status', label: 'AI service status', roles: ADMIN_ROLES, end: true },
  { to: '/admin/ai-config', label: 'AI configuration', roles: ADMIN_ROLES, end: true },
  { to: '/admin/settings', label: 'System settings', roles: ADMIN_ROLES, end: true },
  { to: '/admin/logs-health', label: 'Logs and health', roles: ADMIN_ROLES, end: true },
  { to: '/notifications', label: 'Notifications', roles: ALL_ROLES, end: true },
  { to: '/profile', label: 'Profile', roles: ALL_ROLES, end: true }
]);

export function navItemsForRole(role) {
  return NAV_ITEMS.filter((item) => item.roles.includes(role)).map((item) => ({
    to: item.to,
    end: item.end,
    label: item.labels?.[role] ?? item.label
  }));
}
