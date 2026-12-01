import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { auditLogger } from '../../middleware/auditLogger.js';
import { authorizeRole } from '../../middleware/authorizeRole.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTION } from '../../shared/constants/auditActions.js';
import { ROLES } from '../../shared/constants/roles.js';
import { AI_CONFIG_KEY, SYSTEM_SETTINGS_KEY } from '../../shared/constants/aiConfig.js';
import * as controller from './admin.controller.js';
import {
  aiStatusQuerySchema,
  listAiLogsQuerySchema,
  listAuditQuerySchema,
  listRoleChangesQuerySchema,
  oversightProjectsQuerySchema,
  oversightTeamsQuerySchema,
  projectIdParamSchema,
  statsQuerySchema,
  updateAiConfigSchema,
  updateSettingsSchema
} from './admin.validators.js';

const router = Router();

router.use(authenticate);

const adminView = authorizeRole(ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN);
const subAdminOnly = authorizeRole(ROLES.SUB_ADMIN);
const superAdminOnly = authorizeRole(ROLES.SUPER_ADMIN);

router.get('/ai-config', adminView, controller.getAiConfig);

router.put(
  '/ai-config',
  subAdminOnly,
  validate({ body: updateAiConfigSchema }),
  auditLogger({
    action: AUDIT_ACTION.AI_CONFIG_UPDATE,
    targetType: 'ai_configuration',
    resolve: () => ({ targetId: AI_CONFIG_KEY, metadata: { category: 'configuration' } })
  }),
  controller.updateAiConfig
);

router.get('/ai-status', adminView, validate({ query: aiStatusQuerySchema }), controller.getAiStatus);

router.get('/stats', adminView, validate({ query: statsQuerySchema }), controller.getStats);

router.get('/health', adminView, controller.getHealth);

router.get('/logs', adminView, validate({ query: listAiLogsQuerySchema }), controller.listAiLogs);

router.get('/settings', adminView, controller.getSettings);

router.put(
  '/settings',
  subAdminOnly,
  validate({ body: updateSettingsSchema }),
  auditLogger({
    action: AUDIT_ACTION.SETTINGS_UPDATE,
    targetType: 'system_settings',
    resolve: () => ({ targetId: SYSTEM_SETTINGS_KEY, metadata: { category: 'configuration' } })
  }),
  controller.updateSettings
);

router.get('/audit', superAdminOnly, validate({ query: listAuditQuerySchema }), controller.listAudit);

router.get(
  '/role-changes',
  superAdminOnly,
  validate({ query: listRoleChangesQuerySchema }),
  controller.listRoleChanges
);

router.get(
  '/oversight/projects',
  adminView,
  validate({ query: oversightProjectsQuerySchema }),
  controller.listOversightProjects
);

router.get(
  '/oversight/projects/:id',
  adminView,
  validate({ params: projectIdParamSchema }),
  controller.getOversightProject
);

router.get(
  '/oversight/teams',
  adminView,
  validate({ query: oversightTeamsQuerySchema }),
  controller.listOversightTeams
);

export default router;
