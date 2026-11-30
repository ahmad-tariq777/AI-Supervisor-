import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { validate } from '../../middleware/validate.js';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import * as controller from './aiGateway.controller.js';
import { aiJobIdParamSchema } from './aiGateway.validators.js';

const router = Router();

router.use(authenticate);
router.use(authorizeRole(...ROLE_VALUES));

router.get('/:id', validate({ params: aiJobIdParamSchema }), controller.getAiJob);

export default router;
