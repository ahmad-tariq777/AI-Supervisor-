import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { auditLogger } from '../../middleware/auditLogger.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTION } from '../../shared/constants/auditActions.js';
import { ROLE_VALUES, ROLES } from '../../shared/constants/roles.js';
import * as controller from './users.controller.js';
import {
  changePasswordSchema,
  listUsersQuerySchema,
  updateProfileSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema
} from './users.validators.js';

const router = Router();

router.use(authenticate);

router.get('/me', authorizeRole(...ROLE_VALUES), controller.getMe);

router.patch(
  '/me',
  authorizeRole(...ROLE_VALUES),
  validate({ body: updateProfileSchema }),
  auditLogger({
    action: AUDIT_ACTION.PROFILE_UPDATE,
    targetType: 'user',
    resolve: (req) => ({
      targetId: req.user.id,
      metadata: { fields: Object.keys(req.body ?? {}) }
    })
  }),
  controller.updateMe
);

router.post(
  '/me/password',
  authorizeRole(...ROLE_VALUES),
  validate({ body: changePasswordSchema }),
  auditLogger({
    action: AUDIT_ACTION.AUTH_PASSWORD_CHANGE,
    targetType: 'user',
    resolve: (req) => ({ targetId: req.user.id })
  }),
  controller.changeMyPassword
);

const superAdminOnly = authorizeRole(ROLES.SUPER_ADMIN);

router.get('/', superAdminOnly, validate({ query: listUsersQuerySchema }), controller.listUsers);

router.get('/:id', superAdminOnly, validate({ params: userIdParamSchema }), controller.getUser);

router.patch(
  '/:id/status',
  superAdminOnly,
  validate({ params: userIdParamSchema, body: updateUserStatusSchema }),
  auditLogger({
    action: AUDIT_ACTION.USER_STATUS_CHANGE,
    targetType: 'user',
    resolve: (req) => ({
      targetId: req.params.id,
      metadata: { category: 'account', requested: { isActive: req.body?.isActive } }
    })
  }),
  controller.updateUserStatus
);

router.patch(
  '/:id/role',
  superAdminOnly,
  validate({ params: userIdParamSchema, body: updateUserRoleSchema }),
  auditLogger({
    action: AUDIT_ACTION.USER_ROLE_CHANGE,
    targetType: 'user',
    resolve: (req) => ({
      targetId: req.params.id,
      metadata: { requested: { role: req.body?.role } }
    })
  }),
  controller.updateUserRole
);

export default router;
