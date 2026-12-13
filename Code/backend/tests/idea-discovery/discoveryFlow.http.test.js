import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { aiServiceClient } from '../../src/integrations/aiServiceClient.js';
import { aiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';
import { emptyProfileUpdate, fullProfile, ideaInput } from '../helpers/discoverySetup.js';

let harness;
let owner;
let teammate;
let outsider;
let supervisor;
let admin;
let originalCall;
let replies = [];

const { confirm, ...baseProfile } = fullProfile;

before(async () => {
  harness = await startHarness();
  owner = await harness.addUser(ROLES.STUDENT, 'owner');
  teammate = await harness.addUser(ROLES.STUDENT, 'teammate');
  outsider = await harness.addUser(ROLES.STUDENT, 'outsider');
  supervisor = await harness.addUser(ROLES.SUPERVISOR, 'supervisor');
  admin = await harness.addUser(ROLES.SUB_ADMIN, 'admin');

  originalCall = aiServiceClient.call;
  aiServiceClient.call = async (path, envelope) => ({
    requestId: envelope.requestId,
    taskType: envelope.taskType,
    promptVersion: envelope.promptVersion,
    result: replies.shift(),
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

async function newProject(creator, overrides = {}) {
  return harness.projectModel.create({
    title: 'Campus Helper',
    creatorId: creator.id,
    mode: 'individual',
    stage: 'Idea Discovery',
    ...overrides
  });
}

const chat = (profile, message, askedField, skippedFields = []) => ({
  message,
  askedField,
  profile: { ...emptyProfileUpdate, ...profile },
  skippedFields
});

async function answer(project, user, content, reply) {
  replies.push(reply);
  const sent = await harness.request(`/projects/${project.id}/discovery/messages`, {
    method: 'POST',
    user,
    body: { content }
  });
  assert.equal(sent.status, 202);
  await aiGatewayService.whenIdle();
  const job = await harness.request(`/ai-jobs/${sent.body.job.id}`, { user });
  assert.equal(job.body.job.status, 'succeeded');
  return harness.request(`/projects/${project.id}/discovery/profile`, { user });
}

test('the new discovery routes need a signed-in student who leads the project', async () => {
  const project = await newProject(owner, { mode: 'team' });
  harness.teamModel.add({ projectId: project.id, leaderId: owner.id, members: [teammate.id] });
  const routes = [
    ['PUT', `/projects/${project.id}/discovery/profile`, baseProfile],
    ['GET', `/projects/${project.id}/ideas`, undefined],
    ['POST', `/projects/${project.id}/ideas`, ideaInput]
  ];

  for (const [method, path, body] of routes) {
    const anonymous = await harness.request(path, { method, body });
    assert.equal(anonymous.status, 401, `${method} ${path}`);
    assert.equal(anonymous.body.error.code, ErrorCodes.AUTH_REQUIRED);

    for (const user of [supervisor, admin]) {
      const response = await harness.request(path, { method, user, body });
      assert.equal(response.status, 403, `${method} ${path} as ${user.role}`);
    }

    const member = await harness.request(path, { method, user: teammate, body });
    assert.equal(member.status, 403, `${method} ${path} as team member`);

    const stranger = await harness.request(path, { method, user: outsider, body });
    assert.equal(stranger.status, 404, `${method} ${path} as outsider`);
  }
  assert.equal(harness.ideaModel.docs.length, 0);
});

test('the profile review request is validated', async () => {
  const project = await newProject(owner);
  await harness.request(`/projects/${project.id}/discovery/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  const bodies = [
    {},
    { ...baseProfile, skills: 'Python' },
    { ...baseProfile, domain: 42 },
    { ...baseProfile, budget: 'x'.repeat(201) },
    { ...baseProfile, confirm: 'yes' },
    { ...baseProfile, extra: 1 },
    { ...baseProfile, skills: [{ $ne: 'x' }] },
    { ...baseProfile, domain: { $gt: '' } }
  ];
  for (const body of bodies) {
    const response = await harness.request(`/projects/${project.id}/discovery/profile`, {
      method: 'PUT',
      user: owner,
      body
    });
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  }
});

test('the idea request is validated', async () => {
  const project = await newProject(owner);
  const bodies = [
    {},
    { ...ideaInput, title: '' },
    { ...ideaInput, title: 'ab' },
    { ...ideaInput, problemStatement: 'too short' },
    { ...ideaInput, targetUsers: '  ' },
    { ...ideaInput, proposedSolution: 'x'.repeat(2001) },
    { ...ideaInput, title: { $ne: 'x' } },
    { ...ideaInput, isSelected: true },
    { ...ideaInput, source: 'ai' },
    { ...ideaInput, rank: 1 }
  ];
  for (const body of bodies) {
    const response = await harness.request(`/projects/${project.id}/ideas`, { method: 'POST', user: owner, body });
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 70));
    assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  }
  assert.equal(harness.ideaModel.docs.length, 0);
});

test('validation errors name the field so the form can show them', async () => {
  const project = await newProject(owner);
  const response = await harness.request(`/projects/${project.id}/ideas`, {
    method: 'POST',
    user: owner,
    body: { ...ideaInput, title: '', problemStatement: 'short' }
  });
  assert.equal(response.status, 400);
  const fields = response.body.error.details.map((detail) => detail.field);
  assert.ok(fields.includes('title'));
  assert.ok(fields.includes('problemStatement'));
});

test('flow: a student with no idea answers, reviews the profile and confirms it', async () => {
  const project = await newProject(owner);
  const base = `/projects/${project.id}/discovery`;

  const started = await harness.request(`${base}/start`, { method: 'POST', user: owner, body: { path: 'ai_discovery' } });
  assert.equal(started.status, 201);
  assert.equal(started.body.discovery.readyForResearch, false);

  const first = await answer(
    project,
    owner,
    'I want something in health',
    chat({ domain: 'Health' }, 'Great. Which skills do you have?', 'skills')
  );
  assert.equal(first.body.discovery.profile.domain, 'Health');
  assert.equal(first.body.discovery.readyForResearch, false);
  assert.deepEqual(first.body.discovery.missingRequired, ['skills', 'targetUsers', 'budget']);

  const second = await answer(
    project,
    owner,
    'Python, and it is for nurses with no budget',
    chat(
      { skills: ['Python'], targetUsers: ['Nurses'], budget: 'none' },
      'Thanks. Any region in mind?',
      'region'
    )
  );
  assert.equal(second.body.discovery.readyForResearch, true);
  assert.equal(second.body.discovery.complete, false);
  assert.equal(second.body.discovery.messages.length, 5);

  const saved = await harness.request(`${base}/profile`, {
    method: 'PUT',
    user: owner,
    body: { ...baseProfile, skills: ['Python', 'React'], confirm: false }
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.discovery.profile.skills, ['Python', 'React']);
  assert.equal(saved.body.discovery.confirmedAt, null);
  assert.equal('activeTurnId' in saved.body.discovery, false);

  const confirmed = await harness.request(`${base}/profile`, {
    method: 'PUT',
    user: owner,
    body: { ...baseProfile, skills: ['Python', 'React'], confirm: true }
  });
  assert.equal(confirmed.status, 200);
  assert.ok(confirmed.body.discovery.confirmedAt);

  const read = await harness.request(`${base}/profile`, { user: owner });
  assert.equal(read.body.discovery.confirmedAt, confirmed.body.discovery.confirmedAt);
  assert.equal(read.body.discovery.messages.length, 5);
});

test('confirming a profile that misses required fields is refused with the field names', async () => {
  const project = await newProject(owner);
  await harness.request(`/projects/${project.id}/discovery/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  const response = await harness.request(`/projects/${project.id}/discovery/profile`, {
    method: 'PUT',
    user: owner,
    body: { ...baseProfile, domain: '', skills: [], confirm: true }
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  assert.deepEqual(
    response.body.error.details.map((detail) => detail.field),
    ['domain', 'skills']
  );
});

test('the profile cannot be reviewed on the existing-idea path or before a path is chosen', async () => {
  const fresh = await newProject(owner);
  const notStarted = await harness.request(`/projects/${fresh.id}/discovery/profile`, {
    method: 'PUT',
    user: owner,
    body: baseProfile
  });
  assert.equal(notStarted.status, 404);

  await harness.request(`/projects/${fresh.id}/discovery/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'existing_idea' }
  });
  const wrongPath = await harness.request(`/projects/${fresh.id}/discovery/profile`, {
    method: 'PUT',
    user: owner,
    body: baseProfile
  });
  assert.equal(wrongPath.status, 409);
  assert.equal(wrongPath.body.error.code, ErrorCodes.CONFLICT);
});

test('flow: a student with an idea submits it directly and it becomes the selected idea', async () => {
  const project = await newProject(owner);
  const base = `/projects/${project.id}`;

  const started = await harness.request(`${base}/discovery/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'existing_idea' }
  });
  assert.equal(started.status, 201);
  assert.deepEqual(started.body.discovery.messages, []);

  const empty = await harness.request(`${base}/ideas`, { user: owner });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, { ideas: [], selectedIdeaId: null });

  const submitted = await harness.request(`${base}/ideas`, { method: 'POST', user: owner, body: ideaInput });
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.idea.source, 'student');
  assert.equal(submitted.body.idea.isSelected, true);
  assert.equal(submitted.body.idea.title, ideaInput.title);
  assert.equal(submitted.body.selectedIdeaId, submitted.body.idea.id);
  assert.equal('submittedBy' in submitted.body.idea, false);

  const overview = await harness.request(base, { user: owner });
  assert.equal(overview.status, 200);
  assert.equal(overview.body.project.selectedIdeaId, submitted.body.idea.id);
  assert.equal(overview.body.project.stage, 'Idea Discovery');

  const listed = await harness.request(`${base}/ideas`, { user: owner });
  assert.equal(listed.body.ideas.length, 1);
  assert.equal(listed.body.selectedIdeaId, submitted.body.idea.id);

  const edited = await harness.request(`${base}/ideas`, {
    method: 'POST',
    user: owner,
    body: { ...ideaInput, proposedSolution: 'A tablet app that builds the round sheet automatically.' }
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.idea.id, submitted.body.idea.id);
  assert.equal(edited.body.idea.proposedSolution, 'A tablet app that builds the round sheet automatically.');
  const afterEdit = await harness.request(`${base}/ideas`, { user: owner });
  assert.equal(afterEdit.body.ideas.length, 1);
});

test('submitting an idea is written to the audit log', async () => {
  const before = harness.auditModel.entries.length;
  const project = await newProject(owner);
  const response = await harness.request(`/projects/${project.id}/ideas`, {
    method: 'POST',
    user: owner,
    body: ideaInput
  });
  assert.equal(response.status, 201);

  const entries = await harness.waitForAudit(before + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'ideas.submit');
  assert.equal(entry.targetType, 'idea');
  assert.equal(String(entry.targetId), response.body.idea.id);
  assert.equal(String(entry.projectId), project.id);
  assert.equal(entry.outcome, 'success');
  assert.equal(String(entry.actorId), owner.id);
});

test('once an idea is submitted the start path can no longer be switched to AI discovery', async () => {
  const project = await newProject(owner);
  const base = `/projects/${project.id}`;
  await harness.request(`${base}/discovery/start`, { method: 'POST', user: owner, body: { path: 'existing_idea' } });
  await harness.request(`${base}/ideas`, { method: 'POST', user: owner, body: ideaInput });

  const switched = await harness.request(`${base}/discovery/start`, {
    method: 'POST',
    user: owner,
    body: { path: 'ai_discovery' }
  });
  assert.equal(switched.status, 409);
  assert.equal(switched.body.error.code, ErrorCodes.CONFLICT);
});

test('an idea can be submitted without choosing a path first', async () => {
  const project = await newProject(owner);
  const response = await harness.request(`/projects/${project.id}/ideas`, {
    method: 'POST',
    user: owner,
    body: ideaInput
  });
  assert.equal(response.status, 201);
});

test('an idea cannot be submitted after the project left the Idea Discovery stage', async () => {
  const project = await newProject(owner, { stage: 'Analysis and Planning' });
  const response = await harness.request(`/projects/${project.id}/ideas`, {
    method: 'POST',
    user: owner,
    body: ideaInput
  });
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, ErrorCodes.CONFLICT);
});

test('another student cannot read or submit ideas for a project that is not theirs', async () => {
  const project = await newProject(owner);
  await harness.request(`/projects/${project.id}/ideas`, { method: 'POST', user: owner, body: ideaInput });
  const read = await harness.request(`/projects/${project.id}/ideas`, { user: outsider });
  assert.equal(read.status, 404);
  const write = await harness.request(`/projects/${project.id}/ideas`, {
    method: 'POST',
    user: outsider,
    body: ideaInput
  });
  assert.equal(write.status, 404);
  const unknown = await harness.request(`/projects/${'f'.repeat(24)}/ideas`, { user: owner });
  assert.equal(unknown.status, 404);
});

test('when the AI is switched off, answers are refused but an own idea can still be submitted', async () => {
  harness.aiConfigModel.seed({ key: 'default', isEnabled: false });
  try {
    const project = await newProject(owner);
    const base = `/projects/${project.id}`;
    const started = await harness.request(`${base}/discovery/start`, {
      method: 'POST',
      user: owner,
      body: { path: 'ai_discovery' }
    });
    assert.equal(started.status, 201);
    assert.equal(started.body.discovery.messages.length, 1);

    const refused = await harness.request(`${base}/discovery/messages`, {
      method: 'POST',
      user: owner,
      body: { content: 'health' }
    });
    assert.equal(refused.status, 503);
    assert.equal(refused.body.error.code, ErrorCodes.AI_SERVICE_UNAVAILABLE);

    const profile = await harness.request(`${base}/discovery/profile`, { user: owner });
    assert.equal(profile.body.discovery.messages.length, 1);

    const reviewed = await harness.request(`${base}/discovery/profile`, {
      method: 'PUT',
      user: owner,
      body: baseProfile
    });
    assert.equal(reviewed.status, 200);

    const submitted = await harness.request(`${base}/ideas`, { method: 'POST', user: owner, body: ideaInput });
    assert.equal(submitted.status, 201);
  } finally {
    harness.aiConfigModel.seed({ key: 'default', isEnabled: true });
  }
});
