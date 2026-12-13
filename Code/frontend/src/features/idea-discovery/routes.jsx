import { ROLES } from '../../shared/router/roleHome.js';
import DiscoveryChatPage from './pages/DiscoveryChatPage.jsx';
import RequirementProfilePage from './pages/RequirementProfilePage.jsx';
import StartPathPage from './pages/StartPathPage.jsx';
import SubmitIdeaPage from './pages/SubmitIdeaPage.jsx';

export const ideaDiscoveryProtectedRoutes = [
  { path: '/projects/:projectId/discovery', roles: [ROLES.STUDENT], element: <StartPathPage /> },
  { path: '/projects/:projectId/discovery/chat', roles: [ROLES.STUDENT], element: <DiscoveryChatPage /> },
  { path: '/projects/:projectId/discovery/profile', roles: [ROLES.STUDENT], element: <RequirementProfilePage /> },
  { path: '/projects/:projectId/discovery/idea', roles: [ROLES.STUDENT], element: <SubmitIdeaPage /> }
];
