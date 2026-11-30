import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { auditLogger } from '../../middleware/auditLogger.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTION } from '../../shared/constants/auditActions.js';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import * as controller from './users.controller.js';
import { changePasswordSchema, updateProfileSchema } from './users.validators.js';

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

export default router;
