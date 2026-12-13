import { Router } from 'express';
import { auditLogger } from '../../middleware/auditLogger.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { projectContext } from '../../middleware/projectContext.js';
import { aiRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTION } from '../../shared/constants/auditActions.js';
import { PROJECT_ROLES, ROLES } from '../../shared/constants/roles.js';
import * as controller from './discovery.controller.js';
import {
  discoveryMessageSchema,
  startPathSchema,
  submitIdeaSchema,
  updateProfileSchema
} from './discovery.validators.js';

const router = Router();

const guard = [
  authenticate,
  authorizeRole(ROLES.STUDENT),
  projectContext({
    projectRoles: [PROJECT_ROLES.TEAM_LEADER],
    allowSupervisor: false,
    allowInspector: false
  })
];

router.post(
  '/:id/discovery/start',
  ...guard,
  validate({ body: startPathSchema }),
  controller.startDiscovery
);

router.get('/:id/discovery/profile', ...guard, controller.getDiscovery);

router.put(
  '/:id/discovery/profile',
  ...guard,
  validate({ body: updateProfileSchema }),
  controller.updateProfile
);

router.post(
  '/:id/discovery/messages',
  ...guard,
  aiRateLimiter,
  validate({ body: discoveryMessageSchema }),
  controller.sendMessage
);

router.get('/:id/ideas', ...guard, controller.listIdeas);

router.post(
  '/:id/ideas',
  ...guard,
  validate({ body: submitIdeaSchema }),
  auditLogger({ action: AUDIT_ACTION.IDEA_SUBMIT, targetType: 'idea' }),
  controller.submitIdea
);

export default router;
