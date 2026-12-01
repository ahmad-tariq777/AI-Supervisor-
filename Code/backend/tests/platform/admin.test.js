import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeUserModel } from '../helpers/fakeUserModel.js';
import { createFakeProjectModel } from '../helpers/fakeProjectModel.js';
import { createFakeTeamModel } from '../helpers/fakeTeamModel.js';
import { createFakeAuditModel } from '../helpers/fakeAuditModel.js';
import { createFakeAiJobModel } from '../helpers/fakeAiJobModel.js';
import { createFakeAiInteractionLogModel } from '../helpers/fakeAiInteractionLogModel.js';
import { createFakeSingletonModel } from '../helpers/fakeSingletonModel.js';
import { createAdminService } from '../../src/modules/admin/admin.service.js';
import { createAuditService } from '../../src/modules/admin/audit.service.js';
import { checkOllamaConnection, createHealthService } from '../../src/modules/admin/health.service.js';
import { createStatsService } from '../../src/modules/admin/stats.service.js';
import {
  aiConfigSchema,
  listAuditQuerySchema,
  updateAiConfigSchema,
  updateSettingsSchema
} from '../../src/modules/admin/admin.validators.js';
import { createAiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { AI_CONFIG_DEFAULTS } from '../../src/shared/constants/aiConfig.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';

const silent = { info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };
const fixedNow = new Date('2026-01-10T00:00:00.000Z');

async function setup({ checkOllama } = {}) {
  const userModel = createFakeUserModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();
  const auditModel = createFakeAuditModel();
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const aiConfigModel = createFakeSingletonModel();
  const settingsModel = createFakeSingletonModel();
  const auditService = createAuditService({ auditModel, log: silent });
  const checks = [];

  const service = createAdminService({
    aiConfigModel,
    settingsModel,
    userModel,
    projectModel,
    teamModel,
    interactionLogModel,
    auditService,
    checkOllama: async (args) => {
      checks.push(args);
      return checkOllama ? checkOllama(args) : { reachable: true, modelInstalled: true, installedModels: [] };
    },
    log: silent
  });

  const subAdmin = await userModel.create({
    fullName: 'Sam Ops',
    email: 'sam@example.com',
    passwordHash: 'x',
    role: ROLES.SUB_ADMIN
  });
  const actor = { id: subAdmin.id, role: ROLES.SUB_ADMIN };

  return {
    service,
    userModel,
    projectModel,
    teamModel,
    auditModel,
    jobModel,
    interactionLogModel,
    aiConfigModel,
    settingsModel,
    auditService,
    checks,
    subAdmin,
    actor
  };
}

test('AI configuration falls back to documented defaults when nothing is stored', async () => {
  const { service } = await setup();
  const config = await service.getAiConfig();
  assert.equal(config.isDefault, true);
  assert.equal(config.modelName, AI_CONFIG_DEFAULTS.modelName);
  assert.equal(config.ollamaBaseUrl, AI_CONFIG_DEFAULTS.ollamaBaseUrl);
  assert.equal(config.isEnabled, true);
  assert.equal(config.parameters.numCtx, 4096);
  assert.equal(config.rag.topK, 6);
  assert.equal(config.updatedBy, null);
  assert.equal(await service.isAiEnabled(), true);
});

test('changing the model checks Ollama first, saves, and reports a before/after diff', async () => {
  const { service, actor, checks, aiConfigModel } = await setup();
  const result = await service.updateAiConfig(actor, { modelName: 'llama3.2:1b', rag: { topK: 8 } });

  assert.equal(result.changed, true);
  assert.deepEqual(result.changedFields, ['modelName', 'rag.topK']);
  assert.deepEqual(result.before, { modelName: 'llama3.2:3b', rag: { topK: 6 } });
  assert.deepEqual(result.after, { modelName: 'llama3.2:1b', rag: { topK: 8 } });
  assert.deepEqual(checks, [{ baseUrl: 'http://127.0.0.1:11434', modelName: 'llama3.2:1b' }]);

  assert.equal(result.config.modelName, 'llama3.2:1b');
  assert.equal(result.config.rag.topK, 8);
  assert.equal(result.config.rag.chunkSize, 800);
  assert.equal(result.config.isDefault, false);
  assert.equal(result.config.updatedBy.fullName, 'Sam Ops');
  assert.equal(aiConfigModel.doc.updatedBy, actor.id);
});

test('an unreachable Ollama address is rejected and nothing is saved', async () => {
  const { service, actor, aiConfigModel } = await setup({
    checkOllama: async () => ({ reachable: false, modelInstalled: false, installedModels: [] })
  });
  await assert.rejects(
    () => service.updateAiConfig(actor, { ollamaBaseUrl: 'http://10.0.0.5:11434' }),
    (err) => {
      assert.equal(err.code, ErrorCodes.VALIDATION_ERROR);
      assert.equal(err.details[0].field, 'ollamaBaseUrl');
      return true;
    }
  );
  assert.equal(aiConfigModel.doc, null);
});

test('a model that is not installed is rejected with a field error', async () => {
  const { service, actor, aiConfigModel } = await setup({
    checkOllama: async () => ({ reachable: true, modelInstalled: false, installedModels: ['llama3.2:3b'] })
  });
  await assert.rejects(
    () => service.updateAiConfig(actor, { modelName: 'mistral:7b' }),
    (err) => {
      assert.equal(err.code, ErrorCodes.VALIDATION_ERROR);
      assert.equal(err.details[0].field, 'modelName');
      assert.match(err.details[0].message, /mistral:7b/);
      return true;
    }
  );
  assert.equal(aiConfigModel.doc, null);
});

test('tuning settings that do not touch the connection does not call Ollama', async () => {
  const { service, actor, checks } = await setup();
  await service.updateAiConfig(actor, { parameters: { numCtx: 2048 }, rag: { minRelevanceScore: 0.5 } });
  assert.equal(checks.length, 0);
});

test('AI can be switched off without Ollama answering, and the switch is readable', async () => {
  const { service, actor, checks } = await setup({
    checkOllama: async () => ({ reachable: false, modelInstalled: false, installedModels: [] })
  });
  const result = await service.updateAiConfig(actor, { isEnabled: false });
  assert.equal(result.changed, true);
  assert.equal(checks.length, 0);
  assert.equal(await service.isAiEnabled(), false);
});

test('turning AI back on checks Ollama again', async () => {
  const { service, actor, checks } = await setup();
  await service.updateAiConfig(actor, { isEnabled: false });
  await service.updateAiConfig(actor, { isEnabled: true });
  assert.equal(checks.length, 1);
  assert.equal(await service.isAiEnabled(), true);
});

test('saving the same values again changes and writes nothing', async () => {
  const { service, actor, aiConfigModel } = await setup();
  const result = await service.updateAiConfig(actor, { modelName: AI_CONFIG_DEFAULTS.modelName });
  assert.equal(result.changed, false);
  assert.deepEqual(result.changedFields, []);
  assert.equal(aiConfigModel.doc, null);
});

test('a domain cannot be both allowed and denied, even across separate updates', async () => {
  const { service, actor } = await setup();
  await service.updateAiConfig(actor, { rag: { allowedDomains: ['arxiv.org'] } });
  await assert.rejects(
    () => service.updateAiConfig(actor, { rag: { deniedDomains: ['arxiv.org'] } }),
    (err) => {
      assert.equal(err.code, ErrorCodes.VALIDATION_ERROR);
      assert.equal(err.details[0].field, 'rag.deniedDomains');
      return true;
    }
  );
});

test('AI configuration validators accept sensible input and reject unsafe input', () => {
  const ok = updateAiConfigSchema.parse({
    ollamaBaseUrl: ' http://localhost:11434/ ',
    modelName: 'llama3.2:3b',
    rag: { allowedDomains: ['ArXiv.org', 'arxiv.org'] }
  });
  assert.equal(ok.ollamaBaseUrl, 'http://localhost:11434');
  assert.deepEqual(ok.rag.allowedDomains, ['arxiv.org']);

  const bad = [
    { ollamaBaseUrl: 'ftp://host:11434' },
    { ollamaBaseUrl: 'http://user:pw@host:11434' },
    { ollamaBaseUrl: 'http://host:11434/api/tags' },
    { ollamaBaseUrl: 'http://host:11434/?x=1' },
    { ollamaBaseUrl: 'http://169.254.169.254' },
    { ollamaBaseUrl: 'not a url' },
    { modelName: 'bad name!' },
    { modelName: '' },
    { parameters: { numCtx: 100 } },
    { parameters: { numCtx: 4096.5 } },
    { parameters: { temperatureStructured: 1.5 } },
    { parameters: { keepAlive: 'forever' } },
    { parameters: { maxConcurrentGenerations: 0 } },
    { rag: { topK: 0 } },
    { rag: { chunkOverlapPercent: 80 } },
    { rag: { allowedDomains: ['not a domain'] } },
    { rag: { allowedDomains: Array.from({ length: 51 }, (_, i) => `site${i}.org`) } },
    { isEnabled: 'yes' },
    { unknown: true },
    { parameters: { surprise: 1 } },
    {}
  ];
  for (const input of bad) {
    assert.equal(updateAiConfigSchema.safeParse(input).success, false, JSON.stringify(input));
  }
  assert.equal(aiConfigSchema.safeParse({}).success, false);
});

test('settings default to supervisor approval off and update partially', async () => {
  const { service, actor, settingsModel } = await setup();
  const initial = await service.getSettings();
  assert.equal(initial.supervisorApprovalRequired, false);
  assert.equal(initial.notifications.emailEnabled, false);
  assert.equal(initial.isDefault, true);
  assert.equal(await service.isSupervisorApprovalRequired(), false);

  const result = await service.updateSettings(actor, { supervisorApprovalRequired: true });
  assert.equal(result.changed, true);
  assert.deepEqual(result.changedFields, ['supervisorApprovalRequired']);
  assert.deepEqual(result.before, { supervisorApprovalRequired: false });
  assert.deepEqual(result.after, { supervisorApprovalRequired: true });
  assert.equal(result.settings.notifications.emailEnabled, false);
  assert.equal(result.settings.updatedBy.fullName, 'Sam Ops');
  assert.equal(settingsModel.doc.updatedBy, actor.id);
  assert.equal(await service.isSupervisorApprovalRequired(), true);

  const nested = await service.updateSettings(actor, { notifications: { emailEnabled: true } });
  assert.deepEqual(nested.changedFields, ['notifications.emailEnabled']);
  assert.equal(nested.settings.supervisorApprovalRequired, true);

  const same = await service.updateSettings(actor, { supervisorApprovalRequired: true });
  assert.equal(same.changed, false);
});

test('settings validator needs at least one known setting', () => {
  assert.equal(updateSettingsSchema.safeParse({}).success, false);
  assert.equal(updateSettingsSchema.safeParse({ notifications: {} }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ supervisorApprovalRequired: 'true' }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ other: true }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ supervisorApprovalRequired: false }).success, true);
});

test('audit entries can be filtered by actor role, target and promotion category', async () => {
  const { service, auditService, subAdmin } = await setup();
  await auditService.record({
    actorId: 'a1', actorRole: ROLES.SUPER_ADMIN, action: 'users.role_change', targetType: 'user',
    targetId: 'u1', metadata: { category: 'promotion', before: { role: 'student' }, after: { role: 'sub_admin' }, reason: 'ok' }
  });
  await auditService.record({
    actorId: 'a1', actorRole: ROLES.SUPER_ADMIN, action: 'users.role_change', targetType: 'user',
    targetId: 'u2', outcome: 'failure', statusCode: 403, metadata: { requested: { role: 'student' } }
  });
  await auditService.record({
    actorId: subAdmin.id, actorRole: ROLES.SUB_ADMIN, action: 'admin.settings_update', targetType: 'system_settings',
    targetId: 'default', metadata: { category: 'configuration' }
  });

  const bySubAdmin = await service.listAudit({ actorRole: ROLES.SUB_ADMIN });
  assert.equal(bySubAdmin.total, 1);
  assert.equal(bySubAdmin.entries[0].actor.fullName, 'Sam Ops');

  const byTarget = await service.listAudit({ targetType: 'user', targetId: 'u1' });
  assert.equal(byTarget.total, 1);

  const failures = await service.listAudit({ outcome: 'failure' });
  assert.equal(failures.total, 1);

  const history = await service.listRoleChanges({});
  assert.equal(history.total, 1);
  assert.equal(history.changes[0].category, 'promotion');
  assert.equal(history.changes[0].previousRole, 'student');
  assert.equal(history.changes[0].newRole, 'sub_admin');
  assert.equal(history.changes[0].reason, 'ok');

  const demotions = await service.listRoleChanges({ category: 'demotion' });
  assert.equal(demotions.total, 0);
});

test('audit date range filters entries', async () => {
  const { service, auditService } = await setup();
  for (let index = 0; index < 3; index += 1) {
    await auditService.record({ actorId: 'a1', actorRole: ROLES.STUDENT, action: 'auth.login' });
  }
  const all = await service.listAudit({});
  const middle = all.entries[1].createdAt;
  const upToMiddle = await service.listAudit({ to: middle });
  assert.equal(upToMiddle.total, 2);
  const fromMiddle = await service.listAudit({ from: middle });
  assert.equal(fromMiddle.total, 2);
});

test('audit query validator checks ids, dates and ranges', () => {
  assert.equal(listAuditQuerySchema.safeParse({ actorId: 'abc' }).success, false);
  assert.equal(listAuditQuerySchema.safeParse({ action: 'users.role_change' }).success, true);
  assert.equal(listAuditQuerySchema.safeParse({ action: 'drop table' }).success, false);
  assert.equal(listAuditQuerySchema.safeParse({ from: 'yesterday' }).success, false);
  assert.equal(
    listAuditQuerySchema.safeParse({ from: '2026-02-01', to: '2026-01-01' }).success,
    false
  );
  assert.equal(listAuditQuerySchema.parse({}).limit, 50);
});

test('AI logs list traceability data without the model output', async () => {
  const { service, interactionLogModel } = await setup();
  const base = {
    jobId: 'j1', projectId: 'p1', requestedBy: 'u1', promptVersion: 'v1', attempt: 1, durationMs: 120,
    model: 'llama3.2:3b', parameters: { numCtx: 4096 }, sourceIds: ['s1'], mlVersions: {}
  };
  await interactionLogModel.create({
    ...base, taskType: 'research_synthesis', outcome: 'succeeded', output: { secret: 'project content' },
    validation: { passed: true, aiServiceValidated: true, redactions: 0, issues: [] }
  });
  await interactionLogModel.create({
    ...base, jobId: 'j2', taskType: 'idea_generation', outcome: 'failed', output: null,
    validation: { passed: false, aiServiceValidated: null, redactions: 0, issues: [{ path: 'a', message: 'b' }] },
    error: { code: 'AI_RESULT_INVALID', reason: 'invalid_result', message: 'The AI result did not pass the quality checks' }
  });

  const all = await service.listAiLogs({});
  assert.equal(all.total, 2);
  for (const log of all.logs) {
    assert.equal('output' in log, false);
    assert.equal(JSON.stringify(log).includes('project content'), false);
  }

  const failed = await service.listAiLogs({ outcome: 'failed' });
  assert.equal(failed.logs[0].validation.issueCount, 1);
  assert.equal(failed.logs[0].error.code, 'AI_RESULT_INVALID');

  const byTask = await service.listAiLogs({ taskType: 'research_synthesis' });
  assert.equal(byTask.total, 1);
  assert.equal((await service.listAiLogs({ jobId: 'j2' })).total, 1);
});

test('oversight lists projects with people and team size, and searches by title', async () => {
  const { service, userModel, projectModel, teamModel } = await setup();
  const leader = await userModel.create({ fullName: 'Lee Leader', email: 'l@example.com', passwordHash: 'x', role: ROLES.STUDENT });
  const member = await userModel.create({ fullName: 'Mia Member', email: 'm@example.com', passwordHash: 'x', role: ROLES.STUDENT });
  const prof = await userModel.create({ fullName: 'Prof Pat', email: 'p@example.com', passwordHash: 'x', role: ROLES.SUPERVISOR });
  const teamProject = await projectModel.create({
    title: 'Campus Helper', mode: 'team', creatorId: leader.id, stage: 'Execution', supervisorId: prof.id
  });
  teamModel.add({ projectId: teamProject._id, leaderId: leader.id, members: [member.id] });
  await projectModel.create({ title: 'Solo Tracker', mode: 'individual', creatorId: member.id, stage: 'Completed' });

  const all = await service.listOversightProjects({});
  assert.equal(all.total, 2);
  const team = all.projects.find((project) => project.title === 'Campus Helper');
  assert.equal(team.creator.fullName, 'Lee Leader');
  assert.equal(team.supervisor.fullName, 'Prof Pat');
  assert.equal(team.team.memberCount, 1);
  assert.equal(all.projects.find((project) => project.title === 'Solo Tracker').team, null);

  assert.equal((await service.listOversightProjects({ stage: 'Completed' })).total, 1);
  assert.equal((await service.listOversightProjects({ mode: 'team' })).total, 1);
  assert.equal((await service.listOversightProjects({ search: 'CAMPUS' })).total, 1);
  assert.equal((await service.listOversightProjects({ search: '.*' })).total, 0);

  const detail = await service.getOversightProject(teamProject.id);
  assert.equal(detail.project.team.leader.fullName, 'Lee Leader');
  assert.deepEqual(detail.project.team.members.map((entry) => entry.fullName), ['Mia Member']);
  assert.equal(JSON.stringify(detail).includes('passwordHash'), false);
  assert.equal(JSON.stringify(detail).includes('l@example.com'), false);

  await assert.rejects(() => service.getOversightProject('ffffffffffffffffffffffff'), {
    code: ErrorCodes.NOT_FOUND
  });

  const teams = await service.listOversightTeams({});
  assert.equal(teams.total, 1);
  assert.equal(teams.teams[0].project.title, 'Campus Helper');
  assert.equal(teams.teams[0].leader.fullName, 'Lee Leader');
  assert.equal(teams.teams[0].memberCount, 1);
});

test('checkOllamaConnection reads installed models and matches names like Ollama does', async () => {
  const respond = (body, ok = true) => async () => ({ ok, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const tags = { models: [{ name: 'llama3.2:3b' }, { name: 'nomic-embed-text:latest' }] };

  const found = await checkOllamaConnection({ baseUrl: 'http://h:1/', modelName: 'llama3.2:3b', fetchImpl: respond(tags) });
  assert.deepEqual(found, { reachable: true, modelInstalled: true, installedModels: ['llama3.2:3b', 'nomic-embed-text:latest'] });

  const latest = await checkOllamaConnection({ baseUrl: 'http://h:1', modelName: 'nomic-embed-text', fetchImpl: respond(tags) });
  assert.equal(latest.modelInstalled, true);

  const missing = await checkOllamaConnection({ baseUrl: 'http://h:1', modelName: 'llama3.2:1b', fetchImpl: respond(tags) });
  assert.equal(missing.reachable, true);
  assert.equal(missing.modelInstalled, false);

  const calls = [];
  await checkOllamaConnection({
    baseUrl: 'http://h:1/',
    modelName: 'x',
    fetchImpl: async (url, options) => {
      calls.push({ url, redirect: options.redirect });
      return respond(tags)();
    }
  });
  assert.deepEqual(calls, [{ url: 'http://h:1/api/tags', redirect: 'error' }]);

  for (const fetchImpl of [respond({}, false), respond('not json'), async () => { throw new Error('down'); }]) {
    const result = await checkOllamaConnection({ baseUrl: 'http://h:1', modelName: 'x', fetchImpl });
    assert.deepEqual(result, { reachable: false, modelInstalled: false, installedModels: [] });
  }
});

function healthSetup({ db = { connected: true, state: 'connected' }, ai, enabled = true } = {}) {
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const service = createHealthService({
    getDbStatus: async () => db,
    aiClient: { health: async () => ai ?? { reachable: true, healthy: true, status: 'ok', ollama: { reachable: true, model: 'llama3.2:3b', modelInstalled: true, installedModels: ['llama3.2:3b'] } } },
    getAiConfig: async () => ({ isEnabled: enabled, modelName: 'llama3.2:3b', ollamaBaseUrl: 'http://127.0.0.1:11434' }),
    jobModel,
    interactionLogModel,
    now: () => fixedNow,
    uptimeSeconds: () => 125.4,
    memoryUsage: () => ({ rss: 100 * 1024 * 1024, heapUsed: 40 * 1024 * 1024 }),
    runtime: { nodeVersion: 'v22.0.0', environment: 'test' },
    log: silent
  });
  return { service, jobModel, interactionLogModel };
}

test('health reports backend, database and AI service', async () => {
  const { service } = healthSetup();
  const health = await service.check();
  assert.equal(health.status, 'ok');
  assert.equal(health.checkedAt, fixedNow.toISOString());
  assert.equal(health.checks.backend.uptimeSeconds, 125);
  assert.deepEqual(health.checks.backend.memory, { rssMb: 100, heapUsedMb: 40 });
  assert.equal(health.checks.database.connected, true);
  assert.equal(health.checks.aiService.status, 'ok');
  assert.equal(health.checks.aiService.ollama.modelInstalled, true);
});

test('a database outage is down, an AI outage only degrades, a disabled AI is fine', async () => {
  const down = await healthSetup({ db: { connected: false, state: 'disconnected' } }).service.check();
  assert.equal(down.status, 'down');
  assert.equal(down.checks.database.status, 'down');

  const unreachable = { reachable: false, healthy: false, status: null, ollama: null };
  const degraded = await healthSetup({ ai: unreachable }).service.check();
  assert.equal(degraded.status, 'degraded');
  assert.equal(degraded.checks.aiService.status, 'degraded');
  assert.equal(degraded.checks.database.status, 'ok');

  const disabled = await healthSetup({ ai: unreachable, enabled: false }).service.check();
  assert.equal(disabled.status, 'ok');
  assert.equal(disabled.checks.aiService.status, 'disabled');
});

test('a failing configuration read degrades the AI check instead of failing the endpoint', async () => {
  const service = createHealthService({
    getDbStatus: async () => ({ connected: true, state: 'connected' }),
    aiClient: { health: async () => ({ reachable: true, healthy: true, status: 'ok', ollama: null }) },
    getAiConfig: async () => { throw new Error('db hiccup'); },
    jobModel: createFakeAiJobModel(),
    interactionLogModel: createFakeAiInteractionLogModel(),
    now: () => fixedNow,
    log: silent
  });
  const health = await service.check();
  assert.equal(health.status, 'degraded');
  assert.equal(health.checks.aiService.status, 'degraded');
});

test('AI status shows queue, performance and recent errors', async () => {
  const { service, jobModel, interactionLogModel } = healthSetup();
  await jobModel.create({ status: 'queued' });
  await jobModel.create({ status: 'queued' });
  await jobModel.create({ status: 'running' });
  await jobModel.create({ status: 'succeeded' });

  const base = { jobId: 'j', projectId: 'p', requestedBy: 'u', promptVersion: 'v1', attempt: 1, validation: { passed: true, issues: [] } };
  const at = (hoursAgo) => new Date(fixedNow.getTime() - hoursAgo * 3600 * 1000);
  for (const [index, duration] of [100, 200, 300, 400].entries()) {
    await interactionLogModel.create({ ...base, taskType: 'research_synthesis', outcome: 'succeeded', durationMs: duration, createdAt: at(index + 1) });
  }
  await interactionLogModel.create({
    ...base, taskType: 'idea_generation', outcome: 'failed', durationMs: 50, createdAt: at(1),
    error: { code: 'AI_SERVICE_UNAVAILABLE', reason: 'timeout', message: 'The AI service is not available right now' }
  });
  await interactionLogModel.create({ ...base, taskType: 'research_synthesis', outcome: 'succeeded', durationMs: 9999, createdAt: at(100) });

  const status = await service.aiStatus({ windowHours: 24 });
  assert.deepEqual(status.queue, { queued: 2, running: 1 });
  assert.equal(status.configuration.modelName, 'llama3.2:3b');
  assert.equal(status.service.status, 'ok');
  assert.equal(status.usage.windowHours, 24);
  assert.equal(status.usage.total, 5);
  assert.equal(status.usage.failed, 1);
  assert.equal(status.usage.failureRate, 0.2);
  assert.equal(status.usage.averageDurationMs, 250);
  assert.equal(status.usage.p95DurationMs, 400);
  assert.equal('sample' in status.usage, false);
  assert.equal(status.recentErrors.length, 1);
  assert.equal(status.recentErrors[0].code, 'AI_SERVICE_UNAVAILABLE');
  assert.equal(status.recentErrors[0].reason, 'timeout');
});

test('statistics cover users, projects, completion and AI usage', async () => {
  const userModel = createFakeUserModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const stats = createStatsService({ userModel, projectModel, teamModel, jobModel, interactionLogModel, now: () => fixedNow });

  const empty = await stats.collect({ windowDays: 30 });
  assert.equal(empty.projects.completionRate, null);
  assert.equal(empty.ai.interactions.failureRate, null);
  assert.equal(empty.ai.interactions.averageDurationMs, null);

  const make = (role, name, extra = {}) =>
    userModel.create({ fullName: name, email: `${name}@example.com`, passwordHash: 'x', role, ...extra });
  await make(ROLES.STUDENT, 's1');
  await make(ROLES.STUDENT, 's2', { isActive: false });
  await make(ROLES.STUDENT, 's3', { createdAt: new Date('2025-01-01T00:00:00Z') });
  await make(ROLES.SUPERVISOR, 'p1');
  await make(ROLES.SUPER_ADMIN, 'root');

  await projectModel.create({ title: 'A', mode: 'team', creatorId: 'x', stage: 'Completed' });
  await projectModel.create({ title: 'B', mode: 'individual', creatorId: 'x', stage: 'Execution' });
  await projectModel.create({ title: 'C', mode: 'individual', creatorId: 'x', stage: 'Idea Discovery' });
  await projectModel.create({ title: 'D', mode: 'team', creatorId: 'x', stage: 'Idea Discovery' });
  teamModel.add({ projectId: 'a', leaderId: 'x', members: [] });

  await jobModel.create({ status: 'succeeded' });
  await jobModel.create({ status: 'failed' });
  await jobModel.create({ status: 'queued' });

  const base = { jobId: 'j', projectId: 'p', requestedBy: 'u', promptVersion: 'v1', attempt: 1, validation: { passed: true, issues: [] } };
  await interactionLogModel.create({ ...base, taskType: 'research_synthesis', outcome: 'succeeded', durationMs: 100, createdAt: new Date('2026-01-09T00:00:00Z') });
  await interactionLogModel.create({ ...base, taskType: 'research_synthesis', outcome: 'succeeded', durationMs: 300, createdAt: new Date('2026-01-09T01:00:00Z') });
  await interactionLogModel.create({ ...base, taskType: 'idea_generation', outcome: 'failed', durationMs: 20, createdAt: new Date('2026-01-09T02:00:00Z') });
  await interactionLogModel.create({ ...base, taskType: 'idea_generation', outcome: 'succeeded', durationMs: 5000, createdAt: new Date('2025-06-01T00:00:00Z') });

  const result = await stats.collect({ windowDays: 30 });
  assert.equal(result.windowDays, 30);
  assert.equal(result.users.total, 5);
  assert.equal(result.users.active, 4);
  assert.equal(result.users.inactive, 1);
  assert.equal(result.users.students, 3);
  assert.equal(result.users.byRole.supervisor, 1);
  assert.equal(result.users.newInWindow, 4);

  assert.equal(result.projects.total, 4);
  assert.equal(result.projects.completed, 1);
  assert.equal(result.projects.active, 3);
  assert.equal(result.projects.completionRate, 0.25);
  assert.equal(result.projects.byStage['Idea Discovery'], 2);
  assert.deepEqual(result.projects.byMode, { individual: 2, team: 2 });
  assert.equal(result.teams.total, 1);

  assert.deepEqual(result.ai.jobs.byStatus, { queued: 1, running: 0, succeeded: 1, failed: 1 });
  assert.equal(result.ai.jobs.total, 3);
  const interactions = result.ai.interactions;
  assert.equal(interactions.total, 3);
  assert.equal(interactions.failed, 1);
  assert.equal(interactions.failureRate, 0.3333);
  assert.equal(interactions.averageDurationMs, 200);
  assert.deepEqual(interactions.byTaskType, { research_synthesis: 2, idea_generation: 1 });
  assert.equal('sample' in interactions, false);

  const wider = await stats.collect({ windowDays: 365 });
  assert.equal(wider.ai.interactions.total, 4);
});

test('the gateway refuses to start a job while an administrator has switched AI off', async () => {
  const jobModel = createFakeAiJobModel();
  let built = false;
  const gateway = createAiGatewayService({
    jobModel,
    interactionLogModel: createFakeAiInteractionLogModel(),
    contextBuilder: { build: async () => { built = true; throw new Error('should not run'); } },
    aiClient: { call: async () => { throw new Error('should not run'); } },
    resultValidator: { validate() {} },
    isAiEnabled: async () => false,
    log: silent
  });
  await assert.rejects(
    () => gateway.createJob({ taskType: 'discovery_chat', user: { id: 'u', role: ROLES.STUDENT }, projectId: 'p' }),
    (err) => {
      assert.equal(err.code, ErrorCodes.AI_SERVICE_UNAVAILABLE);
      assert.equal(err.status, 503);
      return true;
    }
  );
  assert.equal(built, false);
  assert.equal(jobModel.jobs.length, 0);
});
