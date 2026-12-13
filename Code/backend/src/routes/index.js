import { Router } from 'express';
import { dbStatus } from '../config/db.js';
import { asyncHandler } from '../shared/utils/asyncHandler.js';
import authRouter from '../modules/auth/auth.routes.js';
import usersRouter from '../modules/users/users.routes.js';
import discoveryRouter from '../modules/discovery/discovery.routes.js';
import projectsRouter from '../modules/projects/projects.routes.js';
import notificationsRouter from '../modules/notifications/notifications.routes.js';
import aiGatewayRouter from '../modules/aiGateway/aiGateway.routes.js';
import adminRouter from '../modules/admin/admin.routes.js';

const router = Router();

router.use('/auth', authRouter);
router.use('/users', usersRouter);
router.use('/projects', discoveryRouter);
router.use('/projects', projectsRouter);
router.use('/notifications', notificationsRouter);
router.use('/ai-jobs', aiGatewayRouter);
router.use('/admin', adminRouter);

router.get('/health/live', (req, res) => {
  res.json({ status: 'ok' });
});

router.get(
  '/health/ready',
  asyncHandler(async (req, res) => {
    const database = await dbStatus();
    const ready = database.connected;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'degraded',
      checks: { database }
    });
  })
);

export default router;
