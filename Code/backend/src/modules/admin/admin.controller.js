import { setAuditContext } from '../../middleware/auditLogger.js';
import { AI_CONFIG_KEY, SYSTEM_SETTINGS_KEY } from '../../shared/constants/aiConfig.js';
import { AUDIT_CATEGORY } from '../../shared/constants/auditActions.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { adminService, healthService } from './admin.service.js';
import { statsService } from './stats.service.js';

export const getAiConfig = asyncHandler(async (req, res) => {
  const config = await adminService.getAiConfig();
  res.status(200).json({ config });
});

export const updateAiConfig = asyncHandler(async (req, res) => {
  const { config, changed, changedFields, before, after } = await adminService.updateAiConfig(
    req.user,
    req.body
  );
  setAuditContext(res, {
    targetId: AI_CONFIG_KEY,
    metadata: { category: AUDIT_CATEGORY.CONFIGURATION, changed, changedFields, before, after }
  });
  req.log.info('admin.ai_config_saved', { changed, changedFields });
  res.status(200).json({ config, changed });
});

export const getAiStatus = asyncHandler(async (req, res) => {
  const status = await healthService.aiStatus(req.query);
  res.status(200).json({ status });
});

export const getStats = asyncHandler(async (req, res) => {
  const stats = await statsService.collect(req.query);
  res.status(200).json({ stats });
});

export const getHealth = asyncHandler(async (req, res) => {
  const health = await healthService.check();
  res.status(200).json({ health });
});

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await adminService.getSettings();
  res.status(200).json({ settings });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const { settings, changed, changedFields, before, after } = await adminService.updateSettings(
    req.user,
    req.body
  );
  setAuditContext(res, {
    targetId: SYSTEM_SETTINGS_KEY,
    metadata: { category: AUDIT_CATEGORY.CONFIGURATION, changed, changedFields, before, after }
  });
  req.log.info('admin.settings_saved', { changed, changedFields });
  res.status(200).json({ settings, changed });
});

export const listAudit = asyncHandler(async (req, res) => {
  const result = await adminService.listAudit(req.query);
  res.status(200).json(result);
});

export const listRoleChanges = asyncHandler(async (req, res) => {
  const result = await adminService.listRoleChanges(req.query);
  res.status(200).json(result);
});

export const listAiLogs = asyncHandler(async (req, res) => {
  const result = await adminService.listAiLogs(req.query);
  res.status(200).json(result);
});

export const listOversightProjects = asyncHandler(async (req, res) => {
  const result = await adminService.listOversightProjects(req.query);
  res.status(200).json(result);
});

export const getOversightProject = asyncHandler(async (req, res) => {
  const result = await adminService.getOversightProject(req.params.id);
  res.status(200).json(result);
});

export const listOversightTeams = asyncHandler(async (req, res) => {
  const result = await adminService.listOversightTeams(req.query);
  res.status(200).json(result);
});
