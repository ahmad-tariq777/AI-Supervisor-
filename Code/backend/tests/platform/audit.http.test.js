import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ROLES } from '../../src/shared/constants/roles.js';

let harness;
let student;

before(async () => {
  harness = await startHarness();
  student = await harness.addUser(ROLES.STUDENT, 'audited');
});

after(async () => {
  await harness.close();
});

test('creating a project writes an audit entry with the actor and project', async () => {
  const response = await harness.request('/projects', {
    method: 'POST',
    user: student,
    body: { title: 'Audited project', mode: 'team' }
  });
  assert.equal(response.status, 201);

  const [entry] = await harness.waitForAudit(1);
  assert.equal(entry.action, 'projects.create');
  assert.equal(entry.actorId, student.id);
  assert.equal(entry.actorRole, ROLES.STUDENT);
  assert.equal(entry.targetType, 'project');
  assert.equal(entry.targetId, response.body.project.id);
  assert.equal(entry.projectId, response.body.project.id);
  assert.equal(entry.outcome, 'success');
  assert.equal(entry.statusCode, 201);
  assert.deepEqual(entry.metadata, { mode: 'team' });
  assert.ok(entry.requestId);
});

test('a profile update records which fields changed but not their values', async () => {
  const before = harness.auditModel.entries.length;
  const response = await harness.request('/users/me', {
    method: 'PATCH',
    user: student,
    body: { fullName: 'Renamed Student' }
  });
  assert.equal(response.status, 200);

  const entries = await harness.waitForAudit(before + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'users.profile_update');
  assert.deepEqual(entry.metadata, { fields: ['fullName'] });
});

test('a failed password change is recorded as a failure and never stores the password', async () => {
  const before = harness.auditModel.entries.length;
  const response = await harness.request('/users/me/password', {
    method: 'POST',
    user: student,
    body: { currentPassword: 'wrong-password-1', newPassword: 'brand-new-password-2' }
  });
  assert.equal(response.status, 400);

  const entries = await harness.waitForAudit(before + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'auth.password_change');
  assert.equal(entry.outcome, 'failure');
  assert.equal(entry.statusCode, 400);
  assert.equal(JSON.stringify(entry).includes('wrong-password-1'), false);
  assert.equal(JSON.stringify(entry).includes('brand-new-password-2'), false);
});

test('requests rejected before the controller are not audited', async () => {
  const before = harness.auditModel.entries.length;
  const response = await harness.request('/projects', {
    method: 'POST',
    user: student,
    body: { title: 'x' }
  });
  assert.equal(response.status, 400);

  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(harness.auditModel.entries.length, before);
});
