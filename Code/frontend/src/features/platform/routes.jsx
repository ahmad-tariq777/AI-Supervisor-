import StatusPage from './pages/StatusPage.jsx';
import AiConfigPage from './admin/pages/AiConfigPage.jsx';
import AiStatusPage from './admin/pages/AiStatusPage.jsx';
import AuditLogPage from './admin/pages/AuditLogPage.jsx';
import LogsHealthPage from './admin/pages/LogsHealthPage.jsx';
import OversightPage from './admin/pages/OversightPage.jsx';
import ProjectAdminPage from './admin/pages/ProjectAdminPage.jsx';
import RoleChangeHistoryPage from './admin/pages/RoleChangeHistoryPage.jsx';
import StatisticsPage from './admin/pages/StatisticsPage.jsx';
import SubAdminManagementPage from './admin/pages/SubAdminManagementPage.jsx';
import SystemSettingsPage from './admin/pages/SystemSettingsPage.jsx';
import UserManagementPage from './admin/pages/UserManagementPage.jsx';
import LoginPage from './auth/pages/LoginPage.jsx';
import RegisterPage from './auth/pages/RegisterPage.jsx';
import StudentDashboard from './dashboards/pages/StudentDashboard.jsx';
import SubAdminDashboard from './dashboards/pages/SubAdminDashboard.jsx';
import SuperAdminDashboard from './dashboards/pages/SuperAdminDashboard.jsx';
import SupervisorDashboard from './dashboards/pages/SupervisorDashboard.jsx';
import NotificationsPage from './notifications/pages/NotificationsPage.jsx';
import ProfilePage from './profile/pages/ProfilePage.jsx';
import CreateProjectPage from './projects/pages/CreateProjectPage.jsx';
import ProjectListPage from './projects/pages/ProjectListPage.jsx';
import ProjectOverviewPage from './projects/pages/ProjectOverviewPage.jsx';
import { ROLES } from '../../shared/router/roleHome.js';

const ALL_ROLES = Object.values(ROLES);
const ADMIN_ROLES = [ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN];

export const platformRoutes = [
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/status', element: <StatusPage /> }
];

export const platformProtectedRoutes = [
  { path: '/student', roles: [ROLES.STUDENT], element: <StudentDashboard /> },
  { path: '/supervisor', roles: [ROLES.SUPERVISOR], element: <SupervisorDashboard /> },
  { path: '/sub-admin', roles: [ROLES.SUB_ADMIN], element: <SubAdminDashboard /> },
  { path: '/super-admin', roles: [ROLES.SUPER_ADMIN], element: <SuperAdminDashboard /> },
  { path: '/notifications', roles: ALL_ROLES, element: <NotificationsPage /> },
  { path: '/profile', roles: ALL_ROLES, element: <ProfilePage /> },
  { path: '/projects', roles: ALL_ROLES, element: <ProjectListPage /> },
  { path: '/projects/new', roles: [ROLES.STUDENT], element: <CreateProjectPage /> },
  { path: '/projects/:projectId', roles: ALL_ROLES, element: <ProjectOverviewPage /> },
  { path: '/admin/users', roles: [ROLES.SUPER_ADMIN], element: <UserManagementPage /> },
  { path: '/admin/sub-admins', roles: [ROLES.SUPER_ADMIN], element: <SubAdminManagementPage /> },
  { path: '/admin/role-changes', roles: [ROLES.SUPER_ADMIN], element: <RoleChangeHistoryPage /> },
  { path: '/admin/audit', roles: [ROLES.SUPER_ADMIN], element: <AuditLogPage /> },
  { path: '/admin/oversight', roles: [ROLES.SUPER_ADMIN], element: <OversightPage /> },
  { path: '/admin/projects', roles: [ROLES.SUB_ADMIN], element: <ProjectAdminPage /> },
  { path: '/admin/ai-config', roles: ADMIN_ROLES, element: <AiConfigPage /> },
  { path: '/admin/ai-status', roles: ADMIN_ROLES, element: <AiStatusPage /> },
  { path: '/admin/settings', roles: ADMIN_ROLES, element: <SystemSettingsPage /> },
  { path: '/admin/logs-health', roles: ADMIN_ROLES, element: <LogsHealthPage /> },
  { path: '/admin/statistics', roles: ADMIN_ROLES, element: <StatisticsPage /> }
];
