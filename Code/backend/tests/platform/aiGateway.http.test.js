import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';

let harness;
let student;
let other;

before(async () => {
  harness = await startHarness();
  student = await harness.addUser(ROLES.STUDENT, 'student');
  other = await harness.addUser(ROLES.STUDENT, 'other');
});

after(async () => {
  await harness.close();
});

const seed = (user, overrides = {}) =>
  harness.aiJobModel.create({
    type: 'idea_generation',
    projectId: '1'.repeat(24),
    requestedBy: user.id,
    requesterRole: user.role,
    status: 'queued',
    promptVersion: 'v1',
    context: { profile: { domain: 'health' } },
    ...overrides
  });

test('GET /ai-jobs/:id requires a signed-in user', async () => {
  const job = await seed(student);
  const response = await harness.request(`/ai-jobs/${job.id}`);
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, ErrorCodes.AUTH_REQUIRED);
});

test('the requester sees the job status without the stored context', async () => {
  const job = await seed(student, { attempts: 0 });
  const response = await harness.request(`/ai-jobs/${job.id}`, { user: student });

  assert.equal(response.status, 200);
  assert.equal(response.body.job.id, job.id);
  assert.equal(response.body.job.status, 'queued');
  assert.equal(response.body.job.type, 'idea_generation');
  assert.equal(response.body.job.result, null);
  assert.equal(response.body.job.error, null);
  assert.equal('context' in response.body.job, false);
  assert.equal('requestedBy' in response.body.job, false);
});

test('a running job reports its attempt count', async () => {
  const job = await seed(student, { status: 'running', attempts: 1, startedAt: new Date() });
  const response = await harness.request(`/ai-jobs/${job.id}`, { user: student });
  assert.equal(response.body.job.status, 'running');
  assert.equal(response.body.job.attempts, 1);
  assert.equal(response.body.job.retrying, false);
});

test('a succeeded job returns its result and reference', async () => {
  const job = await seed(student, {
    status: 'succeeded',
    attempts: 1,
    result: { ideas: [{ title: 'A' }] },
    resultRef: { collectionName: 'ideas', id: 'abc' },
    finishedAt: new Date()
  });
  const response = await harness.request(`/ai-jobs/${job.id}`, { user: student });
  assert.equal(response.body.job.status, 'succeeded');
  assert.deepEqual(response.body.job.result, { ideas: [{ title: 'A' }] });
  assert.deepEqual(response.body.job.resultRef, { collection: 'ideas', id: 'abc' });
});

test('a failed job returns a safe error and no result', async () => {
  const job = await seed(student, {
    status: 'failed',
    attempts: 2,
    result: { leaked: true },
    error: { code: 'AI_SERVICE_UNAVAILABLE', message: 'The AI service is not available right now' }
  });
  const response = await harness.request(`/ai-jobs/${job.id}`, { user: student });
  assert.equal(response.body.job.status, 'failed');
  assert.equal(response.body.job.result, null);
  assert.deepEqual(response.body.job.error, {
    code: 'AI_SERVICE_UNAVAILABLE',
    message: 'The AI service is not available right now'
  });
});

test('other users, including admins, get 404 for someone else\'s job', async () => {
  const job = await seed(student);
  const admin = await harness.addUser(ROLES.SUB_ADMIN, 'admin');
  for (const user of [other, admin]) {
    const response = await harness.request(`/ai-jobs/${job.id}`, { user });
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, ErrorCodes.NOT_FOUND);
  }
});

test('unknown and malformed ids are rejected', async () => {
  const missing = await harness.request(`/ai-jobs/${'f'.repeat(24)}`, { user: student });
  assert.equal(missing.status, 404);

  const malformed = await harness.request('/ai-jobs/not-an-id', { user: student });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, ErrorCodes.VALIDATION_ERROR);
});

test('every human role can read its own job', async () => {
  for (const role of [ROLES.SUPERVISOR, ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN]) {
    const user = await harness.addUser(role, `owner-${role}`);
    const job = await seed(user);
    const response = await harness.request(`/ai-jobs/${job.id}`, { user });
    assert.equal(response.status, 200, role);
  }
});

test('other methods on a job are not available', async () => {
  const job = await seed(student);
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    const response = await harness.request(`/ai-jobs/${job.id}`, { method, user: student, body: {} });
    assert.equal(response.status, 404, method);
  }
});
