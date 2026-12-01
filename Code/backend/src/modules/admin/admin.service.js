import { aiServiceClient } from '../../integrations/aiServiceClient.js';
import { dbStatus } from '../../config/db.js';
import { AppError } from '../../shared/errors/AppError.js';
import {
  AI_CONFIG_DEFAULTS,
  AI_CONFIG_KEY,
  SYSTEM_SETTINGS_DEFAULTS,
  SYSTEM_SETTINGS_KEY
} from '../../shared/constants/aiConfig.js';
import { escapeRegex, skipFor } from '../../shared/utils/pagination.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { AiInteractionLog } from '../aiGateway/aiInteractionLog.model.js';
import { AiJob } from '../aiGateway/aiJob.model.js';
import { publicProject } from '../projects/projects.service.js';
import { Project } from '../projects/project.model.js';
import { Team } from '../teams/team.model.js';
import { User } from '../users/user.model.js';
import { AiConfiguration } from './aiConfiguration.model.js';
import { aiConfigSchema } from './admin.validators.js';
import { auditService as defaultAuditService } from './audit.service.js';
import { checkOllamaConnection, createHealthService } from './health.service.js';
import { SystemSettings } from './systemSettings.model.js';

const plain = (doc) => (typeof doc?.toObject === 'function' ? doc.toObject() : (doc ?? {}));
const idOrNull = (value) => (value ? String(value) : null);
const isoOrNull = (value) => (value ? new Date(value).toISOString() : null);

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function diffSection(before, after, keys) {
  const changed = [];
  const beforeValues = {};
  const afterValues = {};
  for (const key of keys) {
    if (!sameValue(before?.[key], after?.[key])) {
      changed.push(key);
      beforeValues[key] = before?.[key] ?? null;
      afterValues[key] = after?.[key] ?? null;
    }
  }
  return { changed, before: beforeValues, after: afterValues };
}

export function diffConfig(before, after, { scalars, sections }) {
  const changedFields = [];
  const beforeOut = {};
  const afterOut = {};

  const top = diffSection(before, after, scalars);
  changedFields.push(...top.changed);
  Object.assign(beforeOut, top.before);
  Object.assign(afterOut, top.after);

  for (const [section, keys] of Object.entries(sections)) {
    const nested = diffSection(before?.[section], after?.[section], keys);
    if (nested.changed.length === 0) continue;
    changedFields.push(...nested.changed.map((key) => `${section}.${key}`));
    beforeOut[section] = nested.before;
    afterOut[section] = nested.after;
  }

  return { changedFields, before: beforeOut, after: afterOut };
}

const AI_CONFIG_SHAPE = Object.freeze({
  scalars: Object.freeze(['ollamaBaseUrl', 'modelName', 'isEnabled']),
  sections: Object.freeze({
    parameters: Object.freeze(Object.keys(AI_CONFIG_DEFAULTS.parameters)),
    rag: Object.freeze(Object.keys(AI_CONFIG_DEFAULTS.rag))
  })
});

const SETTINGS_SHAPE = Object.freeze({
  scalars: Object.freeze(['supervisorApprovalRequired']),
  sections: Object.freeze({
    notifications: Object.freeze(Object.keys(SYSTEM_SETTINGS_DEFAULTS.notifications))
  })
});

function pickDefined(source, keys) {
  const out = {};
  for (const key of keys) {
    if (source?.[key] !== undefined && source?.[key] !== null) out[key] = source[key];
  }
  return out;
}

function toAiConfigValues(doc) {
  const stored = plain(doc);
  return {
    ollamaBaseUrl: stored.ollamaBaseUrl ?? AI_CONFIG_DEFAULTS.ollamaBaseUrl,
    modelName: stored.modelName ?? AI_CONFIG_DEFAULTS.modelName,
    isEnabled: stored.isEnabled ?? AI_CONFIG_DEFAULTS.isEnabled,
    parameters: {
      ...AI_CONFIG_DEFAULTS.parameters,
      ...pickDefined(stored.parameters, Object.keys(AI_CONFIG_DEFAULTS.parameters))
    },
    rag: {
      ...AI_CONFIG_DEFAULTS.rag,
      ...pickDefined(stored.rag, Object.keys(AI_CONFIG_DEFAULTS.rag)),
      allowedDomains: [...(stored.rag?.allowedDomains ?? [])],
      deniedDomains: [...(stored.rag?.deniedDomains ?? [])]
    }
  };
}

function toSettingsValues(doc) {
  const stored = plain(doc);
  return {
    supervisorApprovalRequired:
      stored.supervisorApprovalRequired ?? SYSTEM_SETTINGS_DEFAULTS.supervisorApprovalRequired,
    notifications: {
      ...SYSTEM_SETTINGS_DEFAULTS.notifications,
      ...pickDefined(stored.notifications, Object.keys(SYSTEM_SETTINGS_DEFAULTS.notifications))
    }
  };
}

function validationFailure(issues) {
  return AppError.validation(
    'The request is not valid',
    issues.map((issue) => ({
      source: 'body',
      field: issue.path.join('.'),
      message: issue.message
    }))
  );
}

export function publicAiLog(entry) {
  return {
    id: String(entry.id ?? entry._id),
    jobId: idOrNull(entry.jobId),
    projectId: idOrNull(entry.projectId),
    requestedBy: idOrNull(entry.requestedBy),
    taskType: entry.taskType,
    promptVersion: entry.promptVersion,
    requestId: entry.requestId ?? null,
    attempt: entry.attempt,
    outcome: entry.outcome,
    model: entry.model ?? null,
    parameters: entry.parameters ?? null,
    sourceIds: [...(entry.sourceIds ?? [])],
    mlVersions: entry.mlVersions ?? {},
    validation: {
      passed: entry.validation?.passed ?? null,
      aiServiceValidated: entry.validation?.aiServiceValidated ?? null,
      redactions: entry.validation?.redactions ?? 0,
      issueCount: entry.validation?.issues?.length ?? 0
    },
    error: entry.error
      ? { code: entry.error.code ?? null, reason: entry.error.reason ?? null, message: entry.error.message ?? null }
      : null,
    durationMs: entry.durationMs ?? 0,
    createdAt: entry.createdAt
  };
}

export function createAdminService({
  aiConfigModel,
  settingsModel,
  userModel,
  projectModel,
  teamModel,
  interactionLogModel,
  auditService = defaultAuditService,
  checkOllama = checkOllamaConnection,
  log = defaultLogger
}) {
  async function loadUsers(ids) {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    if (unique.length === 0) return new Map();
    const users = await userModel.find({ _id: { $in: unique } });
    return new Map(users.map((user) => [String(user.id ?? user._id), user]));
  }

  const nameOf = (users, id) => {
    const user = id ? users.get(String(id)) : null;
    return user
      ? { id: String(user.id ?? user._id), fullName: user.fullName, role: user.role ?? null }
      : id
        ? { id: String(id), fullName: null, role: null }
        : null;
  };

  async function getAiConfig() {
    const doc = await aiConfigModel.findOne({ key: AI_CONFIG_KEY });
    const users = await loadUsers([doc?.updatedBy]);
    return {
      ...toAiConfigValues(doc),
      isDefault: !doc,
      updatedAt: isoOrNull(doc?.updatedAt),
      updatedBy: nameOf(users, doc?.updatedBy)
    };
  }

  async function isAiEnabled() {
    const doc = await aiConfigModel.findOne({ key: AI_CONFIG_KEY });
    return toAiConfigValues(doc).isEnabled;
  }

  async function updateAiConfig(actor, patch) {
    const currentDoc = await aiConfigModel.findOne({ key: AI_CONFIG_KEY });
    const current = toAiConfigValues(currentDoc);

    const merged = {
      ollamaBaseUrl: patch.ollamaBaseUrl ?? current.ollamaBaseUrl,
      modelName: patch.modelName ?? current.modelName,
      isEnabled: patch.isEnabled ?? current.isEnabled,
      parameters: { ...current.parameters, ...patch.parameters },
      rag: { ...current.rag, ...patch.rag }
    };

    const parsed = aiConfigSchema.safeParse(merged);
    if (!parsed.success) throw validationFailure(parsed.error.issues);
    const next = parsed.data;

    const diff = diffConfig(current, next, AI_CONFIG_SHAPE);
    if (diff.changedFields.length === 0) {
      return { config: await getAiConfig(), changed: false, ...diff };
    }

    const connectionChanged =
      next.ollamaBaseUrl !== current.ollamaBaseUrl ||
      next.modelName !== current.modelName ||
      (next.isEnabled && !current.isEnabled);

    if (next.isEnabled && connectionChanged) {
      const connection = await checkOllama({ baseUrl: next.ollamaBaseUrl, modelName: next.modelName });
      if (!connection.reachable) {
        throw AppError.validation('The AI configuration could not be verified', [
          { source: 'body', field: 'ollamaBaseUrl', message: 'Ollama did not answer at this address' }
        ]);
      }
      if (!connection.modelInstalled) {
        throw AppError.validation('The AI configuration could not be verified', [
          {
            source: 'body',
            field: 'modelName',
            message: `The model ${next.modelName} is not installed in Ollama`
          }
        ]);
      }
    }

    await aiConfigModel.findOneAndUpdate(
      { key: AI_CONFIG_KEY },
      {
        $set: {
          ollamaBaseUrl: next.ollamaBaseUrl,
          modelName: next.modelName,
          isEnabled: next.isEnabled,
          parameters: next.parameters,
          rag: next.rag,
          updatedBy: actor.id
        }
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    log.info('admin.ai_config_updated', { actorId: actor.id, changedFields: diff.changedFields });
    return { config: await getAiConfig(), changed: true, ...diff };
  }

  async function getSettings() {
    const doc = await settingsModel.findOne({ key: SYSTEM_SETTINGS_KEY });
    const users = await loadUsers([doc?.updatedBy]);
    return {
      ...toSettingsValues(doc),
      isDefault: !doc,
      updatedAt: isoOrNull(doc?.updatedAt),
      updatedBy: nameOf(users, doc?.updatedBy)
    };
  }

  async function updateSettings(actor, patch) {
    const currentDoc = await settingsModel.findOne({ key: SYSTEM_SETTINGS_KEY });
    const current = toSettingsValues(currentDoc);

    const next = {
      supervisorApprovalRequired:
        patch.supervisorApprovalRequired ?? current.supervisorApprovalRequired,
      notifications: { ...current.notifications, ...patch.notifications }
    };

    const diff = diffConfig(current, next, SETTINGS_SHAPE);
    if (diff.changedFields.length === 0) {
      return { settings: await getSettings(), changed: false, ...diff };
    }

    await settingsModel.findOneAndUpdate(
      { key: SYSTEM_SETTINGS_KEY },
      {
        $set: {
          supervisorApprovalRequired: next.supervisorApprovalRequired,
          notifications: next.notifications,
          updatedBy: actor.id
        }
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    log.info('admin.settings_updated', { actorId: actor.id, changedFields: diff.changedFields });
    return { settings: await getSettings(), changed: true, ...diff };
  }

  async function isSupervisorApprovalRequired() {
    const doc = await settingsModel.findOne({ key: SYSTEM_SETTINGS_KEY });
    return toSettingsValues(doc).supervisorApprovalRequired;
  }

  async function listAudit(query) {
    const result = await auditService.list(query);
    const users = await loadUsers(result.entries.map((entry) => entry.actorId));
    return {
      ...result,
      entries: result.entries.map((entry) => ({ ...entry, actor: nameOf(users, entry.actorId) }))
    };
  }

  async function listRoleChanges(query) {
    const result = await auditService.listRoleChanges(query);
    const users = await loadUsers(
      result.changes.flatMap((change) => [change.actorId, change.targetId])
    );
    const withEmail = (id) => {
      const user = id ? users.get(String(id)) : null;
      return { ...nameOf(users, id), email: user?.email ?? null };
    };
    return {
      ...result,
      changes: result.changes.map((change) => ({
        ...change,
        actor: nameOf(users, change.actorId),
        target: withEmail(change.targetId)
      }))
    };
  }

  async function listAiLogs({ page = 1, limit = 50, taskType, outcome, projectId, jobId, from, to }) {
    const filter = {
      ...(taskType ? { taskType } : {}),
      ...(outcome ? { outcome } : {}),
      ...(projectId ? { projectId } : {}),
      ...(jobId ? { jobId } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } }
        : {})
    };

    const [entries, total] = await Promise.all([
      interactionLogModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(page, limit))
        .limit(limit),
      interactionLogModel.countDocuments(filter)
    ]);

    return { logs: entries.map(publicAiLog), page, limit, total };
  }

  const teamSummary = (team, users) =>
    team
      ? {
          id: String(team.id ?? team._id),
          leader: nameOf(users, team.leaderId),
          members: (team.members ?? []).map((member) => ({
            ...nameOf(users, member.userId),
            joinedAt: member.joinedAt ?? null
          })),
          memberCount: (team.members ?? []).length
        }
      : null;

  async function listOversightProjects({ page = 1, limit = 20, stage, mode, search }) {
    const filter = {
      ...(stage ? { stage } : {}),
      ...(mode ? { mode } : {}),
      ...(search ? { title: new RegExp(escapeRegex(search), 'i') } : {})
    };

    const [projects, total] = await Promise.all([
      projectModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(page, limit))
        .limit(limit),
      projectModel.countDocuments(filter)
    ]);

    const projectIds = projects.map((project) => project._id);
    const teams = projectIds.length ? await teamModel.find({ projectId: { $in: projectIds } }) : [];
    const teamByProject = new Map(teams.map((team) => [String(team.projectId), team]));
    const users = await loadUsers(
      projects.flatMap((project) => [project.creatorId, project.supervisorId])
    );

    return {
      projects: projects.map((project) => {
        const team = teamByProject.get(String(project._id));
        return {
          ...publicProject(project),
          creator: nameOf(users, project.creatorId),
          supervisor: nameOf(users, project.supervisorId),
          team: team
            ? { id: String(team.id ?? team._id), memberCount: (team.members ?? []).length }
            : null
        };
      }),
      page,
      limit,
      total
    };
  }

  async function getOversightProject(projectId) {
    const project = await projectModel.findById(projectId);
    if (!project) throw AppError.notFound('Project not found');

    const teams = await teamModel.find({ projectId: project._id });
    const team = teams[0] ?? null;
    const users = await loadUsers([
      project.creatorId,
      project.supervisorId,
      team?.leaderId,
      ...(team?.members ?? []).map((member) => member.userId)
    ]);

    return {
      project: {
        ...publicProject(project),
        creator: nameOf(users, project.creatorId),
        supervisor: nameOf(users, project.supervisorId),
        team: teamSummary(team, users)
      }
    };
  }

  async function listOversightTeams({ page = 1, limit = 20 }) {
    const [teams, total] = await Promise.all([
      teamModel
        .find({})
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(page, limit))
        .limit(limit),
      teamModel.countDocuments({})
    ]);

    const projects = teams.length
      ? await projectModel.find({ _id: { $in: teams.map((team) => team.projectId) } })
      : [];
    const projectById = new Map(projects.map((project) => [String(project._id), project]));
    const users = await loadUsers(
      teams.flatMap((team) => [team.leaderId, ...(team.members ?? []).map((member) => member.userId)])
    );

    return {
      teams: teams.map((team) => {
        const project = projectById.get(String(team.projectId));
        return {
          ...teamSummary(team, users),
          project: project
            ? { id: String(project._id), title: project.title, stage: project.stage }
            : { id: String(team.projectId), title: null, stage: null },
          createdAt: team.createdAt ?? null
        };
      }),
      page,
      limit,
      total
    };
  }

  return {
    getAiConfig,
    isAiEnabled,
    updateAiConfig,
    getSettings,
    updateSettings,
    isSupervisorApprovalRequired,
    listAudit,
    listRoleChanges,
    listAiLogs,
    listOversightProjects,
    getOversightProject,
    listOversightTeams
  };
}

export const adminService = createAdminService({
  aiConfigModel: AiConfiguration,
  settingsModel: SystemSettings,
  userModel: User,
  projectModel: Project,
  teamModel: Team,
  interactionLogModel: AiInteractionLog
});

export const healthService = createHealthService({
  getDbStatus: dbStatus,
  aiClient: aiServiceClient,
  getAiConfig: () => adminService.getAiConfig(),
  jobModel: AiJob,
  interactionLogModel: AiInteractionLog
});
