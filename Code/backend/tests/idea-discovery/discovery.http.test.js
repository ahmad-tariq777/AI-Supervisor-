import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { aiServiceClient } from '../../src/integrations/aiServiceClient.js';
import { aiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';

let harness;
let owner;
let teammate;
let outsider;
let supervisor;
let admin;
let project;
let originalCall;
let aiReply;

const empty = { domain: '', interests: [], skills: [], targetUsers: [], region: '', budget: '', resources: [], constraints: [] };

before(async () => {
  harness = await startHarness();
  owner = await harness.addUser(ROLES.STUDENT, 'owner');
  teammate = await harness.addUser(ROLES.STUDENT, 'teammate');
  outsider = await harness.addUser(ROLES.STUDENT, 'outsider');
  supervisor = await harness.addUser(ROLES.SUPERVISOR, 'supervisor');
  admin = await harness.addUser(ROLES.SUB_ADMIN, 'admin');
  project = await harness.projectModel.create({
    title: 'Campus Helper',
    creatorId: owner.id,
    supervisorId: supervisor.id,
    mode: 'team',
    stage: 'Idea Discovery'
  });
  harness.teamModel.add({ projectId: project.id, leaderId: owner.id, members: [teammate.id] });

  originalCall = aiServiceClient.call;
  aiServiceClient.call = async (path, envelope) => ({
    requestId: envelope.requestId,
    taskType: envelope.taskType,
    promptVersion: envelope.promptVersion,
    result: aiReply,
    model: 'llama3.2:3b',
    parameters: { temperature: 0.6, numCtx: 4096 },
    mlVersions: {},
    sourceIds: [],
    validated: true,
    attempts: 1,
    timings: { totalMs: 5, modelMs: 4, loadMs: 0 }
  });
});

after(async () => {
  aiServiceClient.call = originalCall;
  await harness.close();
});

const base = () => `/projects/${project.id}/discovery`;

test('discovery routes require a signed-in user', async () => {
  for (const [method, path] of [
    ['POST', '/start'],
    ['GET', '/profile'],
    ['POST', '/messages']
  ]) {
    const response = await harness.request(`${base()}${path}`, { method, body: method === 'POST' ? {} : undefined });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.body.error.code, ErrorCodes.AUTH_REQUIRED);
  }
});

test('only students may use discovery', async () => {
  for (const user of [supervisor, admin]) {
    const response = await harness.request(`${base()}/profile`, { user });
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, ErrorCodes.FORBIDDEN);
  }
});

test('students outside the project cannot see that it exists', async () => {
  const response = await harness.request(`${base()}/profile`, { user: outsider });
  assert.equal(response.status, 404);
  const unknown = await harness.request(`/projects/${'f'.repeat(24)}/discovery/profile`, { user: owner });
  assert.equal(unknown.status, 404);
  const malformed = await harness.request('/projects/not-an-id/discovery/start', {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  assert.equal(malformed.status, 404);
});

test('team members who are not the leader cannot use discovery', async () => {
  const response = await harness.request(`${base()}/start`, {
    method: 'POST',
    user: teammate,
    body: { path: 'ai_discovery' }
  });
  assert.equal(response.status, 403);
});

test('the profile does not exist until a path is chosen', async () => {
  const response = await harness.request(`${base()}/profile`, { user: owner });
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, ErrorCodes.NOT_FOUND);
});

test('the start request is validated', async () => {
  for (const body of [{}, { path: 'nope' }, { path: 'ai_discovery', extra: 1 }, { path: { $ne: 'x' } }]) {
    const response = await harness.request(`${base()}/start`, { method: 'POST', user: owner, body });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  }
});

test('the leader chooses AI discovery and gets the opening question', async () => {
  const created = await harness.request(`${base()}/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.discovery.path, 'ai_discovery');
  assert.equal(created.body.discovery.messages[0].role, 'assistant');

  const again = await harness.request(`${base()}/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  assert.equal(again.status, 200);

  const read = await harness.request(`${base()}/profile`, { user: owner });
  assert.equal(read.status, 200);
  assert.equal(read.body.discovery.id, created.body.discovery.id);
  assert.equal('activeTurnId' in read.body.discovery, false);
});

test('the message request is validated', async () => {
  for (const body of [{}, { content: '' }, { content: '   ' }, { content: 'x'.repeat(1501) }, { content: { $gt: '' } }, { content: 'hi', extra: true }]) {
    const response = await harness.request(`${base()}/messages`, { method: 'POST', user: owner, body });
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  }
});

test('an answer returns 202 with a job, and the updated profile is available after the job finishes', async () => {
  aiReply = {
    message: 'Health sounds great. What technical skills do you have?',
    askedField: 'skills',
    profile: { ...empty, domain: 'Health' },
    skippedFields: []
  };
  const sent = await harness.request(`${base()}/messages`, {
    method: 'POST',
    user: owner,
    body: { content: 'I like health apps' }
  });
  assert.equal(sent.status, 202);
  assert.equal(sent.body.job.type, 'discovery_chat');
  assert.equal(sent.body.job.projectId, project.id);
  assert.equal(sent.body.discovery.activeJobId, sent.body.job.id);
  assert.equal(sent.body.discovery.messages.at(-1).content, 'I like health apps');

  await aiGatewayService.whenIdle();

  const job = await harness.request(`/ai-jobs/${sent.body.job.id}`, { user: owner });
  assert.equal(job.status, 200);
  assert.equal(job.body.job.status, 'succeeded');
  assert.equal(job.body.job.result.askedField, 'skills');
  assert.equal(job.body.job.resultRef.collection, 'discoveryProfiles');

  const profile = await harness.request(`${base()}/profile`, { user: owner });
  assert.equal(profile.body.discovery.profile.domain, 'Health');
  assert.equal(profile.body.discovery.messages.length, 3);
  assert.equal(profile.body.discovery.messages[2].field, 'skills');
  assert.equal(profile.body.discovery.missingFields[0], 'skills');
  assert.equal(profile.body.discovery.activeJobId, null);
});

test('answers cannot be sent when the existing-idea path was chosen', async () => {
  const other = await harness.projectModel.create({
    title: 'Own idea project',
    creatorId: outsider.id,
    mode: 'individual',
    stage: 'Idea Discovery'
  });
  const start = await harness.request(`/projects/${other.id}/discovery/start`, {
    method: 'POST',
    user: outsider,
    body: { path: 'existing_idea' }
  });
  assert.equal(start.status, 201);
  assert.deepEqual(start.body.discovery.messages, []);

  const response = await harness.request(`/projects/${other.id}/discovery/messages`, {
    method: 'POST',
    user: outsider,
    body: { content: 'hello' }
  });
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, ErrorCodes.CONFLICT);
});

test('another student cannot read or answer someone else\'s discovery', async () => {
  const read = await harness.request(`${base()}/profile`, { user: outsider });
  assert.equal(read.status, 404);
  const write = await harness.request(`${base()}/messages`, {
    method: 'POST',
    user: outsider,
    body: { content: 'hi' }
  });
  assert.equal(write.status, 404);
});
