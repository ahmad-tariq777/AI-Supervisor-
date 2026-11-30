import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { validate } from '../../middleware/validate.js';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import * as controller from './notifications.controller.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema
} from './notifications.validators.js';

const router = Router();

router.use(authenticate);
router.use(authorizeRole(...ROLE_VALUES));

router.get('/', validate({ query: listNotificationsQuerySchema }), controller.listNotifications);

router.get('/unread-count', controller.getUnreadCount);

router.patch('/read-all', controller.markAllNotificationsRead);

router.patch(
  '/:id/read',
  validate({ params: notificationIdParamSchema }),
  controller.markNotificationRead
);

export default router;
