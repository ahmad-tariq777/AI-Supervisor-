import { Router } from 'express';
import { auditLogger } from '../../middleware/auditLogger.js';
import { authRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTION } from '../../shared/constants/auditActions.js';
import * as controller from './auth.controller.js';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema
} from './auth.validators.js';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validate({ body: registerSchema }),
  auditLogger({
    action: AUDIT_ACTION.AUTH_REGISTER,
    targetType: 'user',
    resolve: (req) => ({ metadata: { email: req.body?.email } })
  }),
  controller.register
);

router.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  auditLogger({
    action: AUDIT_ACTION.AUTH_LOGIN,
    targetType: 'user',
    resolve: (req) => ({ metadata: { email: req.body?.email } })
  }),
  controller.login
);

router.post('/refresh', validate({ body: refreshSchema }), controller.refresh);
router.post('/logout', validate({ body: logoutSchema }), controller.logout);

export default router;
