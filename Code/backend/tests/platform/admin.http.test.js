import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';

const OLLAMA_URL = 'http://ollama.test:11434';
const realFetch = globalThis.fetch;
let ollamaUp = true;

let harness;
let superAdmin;
let subAdmin;
let supervisor;
let student;

before(async () => {
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(`${OLLAMA_URL}/`)) {
      if (!ollamaUp) throw new Error('connection refused');
      return new Response(JSON.stringify({ models: [{ name: 'llama3.2:3b' }, { name: 'llama3.2:1b' }] }), {
        status: 200
      });
    }
    return realFetch(url, options);
  };
  harness = await startHarness();
  superAdmin = await harness.addUser(ROLES.SUPER_ADMIN, 'root');
  subAdmin = await harness.addUser(ROLES.SUB_ADMIN, 'ops');
  supervisor = await harness.addUser(ROLES.SUPERVISOR, 'prof');
  student = await harness.addUser(ROLES.STUDENT, 'ada');
});

after(async () => {
  globalThis.fetch = realFetch;
  await harness.close();
});

const ID = '000000000000000000000001';

const ADMIN_VIEW = [
  ['GET', '/admin/ai-config'],
  ['GET', '/admin/ai-status'],
  ['GET', '/admin/stats'],
  ['GET', '/admin/health'],
  ['GET', '/admin/logs'],
  ['GET', '/admin/settings'],
  ['GET', '/admin/oversight/projects'],
  ['GET', `/admin/oversight/projects/${ID}`],
  ['GET', '/admin/oversight/teams']
];
const SUB_ADMIN_WRITE = [
  ['PUT', '/admin/ai-config', { isEnabled: true }],
  ['PUT', '/admin/settings', { supervisorApprovalRequired: true }]
];
const SUPER_ADMIN_ONLY = [
  ['GET', '/admin/audit'],
  ['GET', '/admin/role-changes']
];

test('every admin endpoint needs a signed-in user', async () => {
  for (const [method, path, body] of [...ADMIN_VIEW, ...SUB_ADMIN_WRITE, ...SUPER_ADMIN_ONLY]) {
    const response = await harness.request(path, { method, body });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.body.error.code, ErrorCodes.AUTH_REQUIRED);
  }
});

test('students and supervisors cannot reach any admin endpoint', async () => {
  for (const user of [student, supervisor]) {
    for (const [method, path, body] of [...ADMIN_VIEW, ...SUB_ADMIN_WRITE, ...SUPER_ADMIN_ONLY]) {
      const response = await harness.request(path, { method, user, body });
      assert.equal(response.status, 403, `${user.role} ${method} ${path}`);
    }
  }
});

test('Sub Admin and Super Admin can view, only the Sub Admin can change configuration and settings', async () => {
  for (const [method, path] of ADMIN_VIEW) {
    for (const user of [subAdmin, superAdmin]) {
      const response = await harness.request(path, { method, user });
      assert.notEqual(response.status, 401, `${user.role} ${path}`);
      assert.notEqual(response.status, 403, `${user.role} ${path}`);
    }
  }
  for (const [method, path, body] of SUB_ADMIN_WRITE) {
    const asSuper = await harness.request(path, { method, user: superAdmin, body });
    assert.equal(asSuper.status, 403, `super admin ${method} ${path}`);
  }
});

test('the audit trail and role-change history are for the Super Admin only', async () => {
  for (const [method, path] of SUPER_ADMIN_ONLY) {
    const asSub = await harness.request(path, { method, user: subAdmin });
    assert.equal(asSub.status, 403, path);
    const asSuper = await harness.request(path, { method, user: superAdmin });
    assert.equal(asSuper.status, 200, path);
  }
});

test('AI configuration: defaults, validated save with an Ollama check, and an audit diff', async () => {
  const initial = await harness.request('/admin/ai-config', { user: subAdmin });
  assert.equal(initial.status, 200);
  assert.equal(initial.body.config.isDefault, true);
  assert.equal(initial.body.config.modelName, 'llama3.2:3b');

  const beforeEntries = harness.auditModel.entries.length;
  const saved = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: {
      ollamaBaseUrl: `${OLLAMA_URL}/`,
      modelName: 'llama3.2:1b',
      parameters: { numCtx: 2048 },
      rag: { topK: 8, allowedDomains: ['arxiv.org'] }
    }
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.changed, true);
  assert.equal(saved.body.config.ollamaBaseUrl, OLLAMA_URL);
  assert.equal(saved.body.config.modelName, 'llama3.2:1b');
  assert.equal(saved.body.config.parameters.numCtx, 2048);
  assert.equal(saved.body.config.rag.chunkSize, 800);
  assert.deepEqual(saved.body.config.rag.allowedDomains, ['arxiv.org']);
  assert.equal(saved.body.config.updatedBy.id, subAdmin.id);

  const entries = await harness.waitForAudit(beforeEntries + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'admin.ai_config_update');
  assert.equal(entry.actorId, subAdmin.id);
  assert.equal(entry.targetType, 'ai_configuration');
  assert.equal(entry.targetId, 'default');
  assert.equal(entry.metadata.category, 'configuration');
  assert.deepEqual(entry.metadata.changedFields, [
    'ollamaBaseUrl',
    'modelName',
    'parameters.numCtx',
    'rag.topK',
    'rag.allowedDomains'
  ]);
  assert.equal(entry.metadata.before.modelName, 'llama3.2:3b');
  assert.equal(entry.metadata.after.modelName, 'llama3.2:1b');
  assert.deepEqual(entry.metadata.before.rag, { topK: 6, allowedDomains: [] });
  assert.deepEqual(entry.metadata.after.rag, { topK: 8, allowedDomains: ['arxiv.org'] });

  const read = await harness.request('/admin/ai-config', { user: superAdmin });
  assert.equal(read.body.config.isDefault, false);
  assert.equal(read.body.config.modelName, 'llama3.2:1b');
});

test('AI configuration: unreachable Ollama or missing model gives field errors and keeps the old values', async () => {
  const missingModel = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: { modelName: 'mistral:7b' }
  });
  assert.equal(missingModel.status, 400);
  assert.equal(missingModel.body.error.code, ErrorCodes.VALIDATION_ERROR);
  assert.equal(missingModel.body.error.details[0].field, 'modelName');

  ollamaUp = false;
  const down = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: { modelName: 'llama3.2:3b' }
  });
  ollamaUp = true;
  assert.equal(down.status, 400);
  assert.equal(down.body.error.details[0].field, 'ollamaBaseUrl');

  const read = await harness.request('/admin/ai-config', { user: subAdmin });
  assert.equal(read.body.config.modelName, 'llama3.2:1b');
});

test('AI configuration: invalid and hostile bodies are rejected before anything is saved', async () => {
  const bodies = [
    {},
    { unknown: 1 },
    { ollamaBaseUrl: 'http://user:pw@host:11434' },
    { parameters: { numCtx: 99999 } },
    { rag: { topK: 'many' } },
    { 'parameters.numCtx': 1024 },
    { $set: { isEnabled: false } },
    { rag: { allowedDomains: ['a.org'], $where: 'x' } }
  ];
  for (const body of bodies) {
    const response = await harness.request('/admin/ai-config', { method: 'PUT', user: subAdmin, body });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  const read = await harness.request('/admin/ai-config', { user: subAdmin });
  assert.equal(read.body.config.parameters.numCtx, 2048);
});

test('AI configuration: a domain cannot be allowed and denied at once', async () => {
  const response = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: { rag: { deniedDomains: ['arxiv.org'] } }
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.details[0].field, 'rag.deniedDomains');
});

test('switching AI off saves without contacting Ollama', async () => {
  ollamaUp = false;
  const response = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: { isEnabled: false }
  });
  ollamaUp = true;
  assert.equal(response.status, 200);
  assert.equal(response.body.config.isEnabled, false);

  const health = await harness.request('/admin/health', { user: subAdmin });
  assert.equal(health.body.health.checks.aiService.status, 'disabled');
  assert.equal(health.body.health.checks.aiService.enabled, false);

  const restored = await harness.request('/admin/ai-config', {
    method: 'PUT',
    user: subAdmin,
    body: { isEnabled: true }
  });
  assert.equal(restored.status, 200);
});

test('system settings: defaults, update, and an audit entry', async () => {
  const initial = await harness.request('/admin/settings', { user: superAdmin });
  assert.equal(initial.status, 200);
  assert.equal(initial.body.settings.supervisorApprovalRequired, false);
  assert.equal(initial.body.settings.isDefault, true);

  const beforeEntries = harness.auditModel.entries.length;
  const updated = await harness.request('/admin/settings', {
    method: 'PUT',
    user: subAdmin,
    body: { supervisorApprovalRequired: true }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.changed, true);
  assert.equal(updated.body.settings.supervisorApprovalRequired, true);

  const entries = await harness.waitForAudit(beforeEntries + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'admin.settings_update');
  assert.deepEqual(entry.metadata.changedFields, ['supervisorApprovalRequired']);
  assert.deepEqual(entry.metadata.before, { supervisorApprovalRequired: false });
  assert.deepEqual(entry.metadata.after, { supervisorApprovalRequired: true });

  const unchanged = await harness.request('/admin/settings', {
    method: 'PUT',
    user: subAdmin,
    body: { supervisorApprovalRequired: true }
  });
  assert.equal(unchanged.body.changed, false);

  for (const body of [{}, { supervisorApprovalRequired: 'yes' }, { other: true }, { notifications: { sms: true } }]) {
    const bad = await harness.request('/admin/settings', { method: 'PUT', user: subAdmin, body });
    assert.equal(bad.status, 400, JSON.stringify(body));
  }
});

test('health reports the backend and database and tolerates an unreachable AI service', async () => {
  const response = await harness.request('/admin/health', { user: subAdmin });
  assert.equal(response.status, 200);
  const { health } = response.body;
  assert.equal(health.checks.backend.status, 'ok');
  assert.equal(typeof health.checks.backend.uptimeSeconds, 'number');
  assert.equal(health.checks.aiService.reachable, false);
  assert.equal(health.checks.aiService.status, 'degraded');
  assert.ok(['ok', 'degraded', 'down'].includes(health.status));
});

test('AI status shows configuration, service state, queue and usage', async () => {
  const response = await harness.request('/admin/ai-status?windowHours=48', { user: subAdmin });
  assert.equal(response.status, 200);
  const { status } = response.body;
  assert.equal(status.configuration.modelName, 'llama3.2:1b');
  assert.equal(status.service.reachable, false);
  assert.deepEqual(status.queue, { queued: 0, running: 0 });
  assert.equal(status.usage.windowHours, 48);
  assert.deepEqual(status.recentErrors, []);

  for (const query of ['probe=maybe', 'windowHours=0', 'windowHours=99999', 'extra=1']) {
    const bad = await harness.request(`/admin/ai-status?${query}`, { user: subAdmin });
    assert.equal(bad.status, 400, query);
  }
});

test('statistics summarise users, projects and AI usage', async () => {
  await harness.projectModel.create({ title: 'Done project', mode: 'individual', creatorId: student.id, stage: 'Completed' });
  await harness.projectModel.create({ title: 'Live project', mode: 'team', creatorId: student.id, stage: 'Execution' });

  const response = await harness.request('/admin/stats?windowDays=7', { user: subAdmin });
  assert.equal(response.status, 200);
  const { stats } = response.body;
  assert.equal(stats.windowDays, 7);
  assert.equal(stats.users.total, 4);
  assert.equal(stats.users.students, 1);
  assert.equal(stats.projects.total, 2);
  assert.equal(stats.projects.completed, 1);
  assert.equal(stats.projects.active, 1);
  assert.equal(stats.projects.completionRate, 0.5);
  assert.equal(stats.ai.jobs.total, 0);
  assert.equal(stats.ai.interactions.failureRate, null);

  const bad = await harness.request('/admin/stats?windowDays=1000', { user: subAdmin });
  assert.equal(bad.status, 400);
});

test('AI logs list interactions without their output and filter by outcome', async () => {
  const base = {
    jobId: 'a'.repeat(24), projectId: 'b'.repeat(24), requestedBy: student.id, promptVersion: 'v1',
    attempt: 1, durationMs: 80, model: 'llama3.2:1b', sourceIds: [], mlVersions: {}
  };
  await harness.aiInteractionLogModel.create({
    ...base, taskType: 'discovery_chat', outcome: 'succeeded', output: { reply: 'private project text' },
    validation: { passed: true, aiServiceValidated: true, redactions: 0, issues: [] }
  });
  await harness.aiInteractionLogModel.create({
    ...base, taskType: 'idea_generation', outcome: 'failed', output: null,
    validation: { passed: false, aiServiceValidated: null, redactions: 0, issues: [] },
    error: { code: 'AI_JOB_FAILED', reason: 'rejected', message: 'The AI could not complete this request' }
  });

  const all = await harness.request('/admin/logs', { user: subAdmin });
  assert.equal(all.status, 200);
  assert.equal(all.body.total, 2);
  assert.equal(JSON.stringify(all.body).includes('private project text'), false);

  const failed = await harness.request('/admin/logs?outcome=failed&taskType=idea_generation', { user: superAdmin });
  assert.equal(failed.body.total, 1);
  assert.equal(failed.body.logs[0].error.code, 'AI_JOB_FAILED');

  for (const query of ['outcome=weird', 'taskType=unknown', 'projectId=nope', 'limit=0', 'from=yesterday']) {
    const bad = await harness.request(`/admin/logs?${query}`, { user: subAdmin });
    assert.equal(bad.status, 400, query);
  }
});

test('the Super Admin reviews Sub Admin actions in the audit trail', async () => {
  const response = await harness.request(`/admin/audit?actorRole=${ROLES.SUB_ADMIN}&limit=100`, { user: superAdmin });
  assert.equal(response.status, 200);
  assert.ok(response.body.total >= 2);
  for (const entry of response.body.entries) {
    assert.equal(entry.actorRole, ROLES.SUB_ADMIN);
    assert.equal(entry.actor.fullName, 'Test ops');
  }
  const actions = response.body.entries.map((entry) => entry.action);
  assert.ok(actions.includes('admin.ai_config_update'));
  assert.ok(actions.includes('admin.settings_update'));

  const failures = await harness.request('/admin/audit?outcome=failure', { user: superAdmin });
  assert.ok(failures.body.entries.every((entry) => entry.outcome === 'failure'));

  const bad = await harness.request('/admin/audit?actorId=nope', { user: superAdmin });
  assert.equal(bad.status, 400);
  const reversed = await harness.request('/admin/audit?from=2026-02-01&to=2026-01-01', { user: superAdmin });
  assert.equal(reversed.status, 400);
});

test('oversight shows projects and teams read-only to both administrator roles', async () => {
  const leader = await harness.addUser(ROLES.STUDENT, 'leader');
  const project = await harness.projectModel.create({
    title: 'Oversight Target', mode: 'team', creatorId: leader.id, stage: 'Execution', supervisorId: supervisor.id
  });
  harness.teamModel.add({ projectId: project._id, leaderId: leader.id, members: [student.id] });

  for (const user of [subAdmin, superAdmin]) {
    const list = await harness.request('/admin/oversight/projects?search=oversight', { user });
    assert.equal(list.status, 200);
    assert.equal(list.body.total, 1);
    assert.equal(list.body.projects[0].supervisor.fullName, 'Test prof');
    assert.equal(list.body.projects[0].team.memberCount, 1);

    const detail = await harness.request(`/admin/oversight/projects/${project.id}`, { user });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.project.team.leader.fullName, 'Test leader');
    assert.equal(JSON.stringify(detail.body).includes('@example.com'), false);

    const teams = await harness.request('/admin/oversight/teams', { user });
    assert.equal(teams.status, 200);
    assert.equal(teams.body.teams[0].project.title, 'Oversight Target');
  }

  const missing = await harness.request('/admin/oversight/projects/ffffffffffffffffffffffff', { user: superAdmin });
  assert.equal(missing.status, 404);
  const badId = await harness.request('/admin/oversight/projects/not-an-id', { user: superAdmin });
  assert.equal(badId.status, 400);

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const attempt = await harness.request(`/admin/oversight/projects/${project.id}`, { method, user: superAdmin, body: {} });
    assert.equal(attempt.status, 404, method);
  }
});
