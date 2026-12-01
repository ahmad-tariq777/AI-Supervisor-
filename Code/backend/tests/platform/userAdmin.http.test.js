import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';

let harness;
let superAdmin;
let subAdmin;
let supervisor;
let student;

before(async () => {
  harness = await startHarness();
  superAdmin = await harness.addUser(ROLES.SUPER_ADMIN, 'root');
  subAdmin = await harness.addUser(ROLES.SUB_ADMIN, 'ops');
  supervisor = await harness.addUser(ROLES.SUPERVISOR, 'prof');
  student = await harness.addUser(ROLES.STUDENT, 'ada');
});

after(async () => {
  await harness.close();
});

const USER_ENDPOINTS = [
  ['GET', '/users'],
  ['GET', '/users/000000000000000000000001'],
  ['PATCH', '/users/000000000000000000000001/status'],
  ['PATCH', '/users/000000000000000000000001/role']
];

test('user management needs a signed-in user', async () => {
  for (const [method, path] of USER_ENDPOINTS) {
    const response = await harness.request(path, { method, body: method === 'PATCH' ? {} : undefined });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.body.error.code, ErrorCodes.AUTH_REQUIRED);
  }
});

test('only the Super Admin can manage users', async () => {
  for (const user of [student, supervisor, subAdmin]) {
    for (const [method, path] of USER_ENDPOINTS) {
      const response = await harness.request(path, {
        method,
        user,
        body: method === 'PATCH' ? { isActive: false, role: ROLES.STUDENT } : undefined
      });
      assert.equal(response.status, 403, `${user.role} ${method} ${path}`);
      assert.equal(response.body.error.code, ErrorCodes.FORBIDDEN);
    }
  }
});

test('GET /users/me still returns the caller, not a user lookup', async () => {
  const response = await harness.request('/users/me', { user: subAdmin });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.id, subAdmin.id);
});

test('the Super Admin lists, filters and opens users', async () => {
  const all = await harness.request('/users', { user: superAdmin });
  assert.equal(all.status, 200);
  assert.equal(all.body.total, 4);
  assert.equal('passwordHash' in all.body.users[0], false);

  const students = await harness.request('/users?role=student&search=ADA&limit=5', { user: superAdmin });
  assert.equal(students.status, 200);
  assert.deepEqual(students.body.users.map((user) => user.id), [student.id]);

  const one = await harness.request(`/users/${student.id}`, { user: superAdmin });
  assert.equal(one.status, 200);
  assert.equal(one.body.user.email, 'ada@example.com');

  const missing = await harness.request('/users/ffffffffffffffffffffffff', { user: superAdmin });
  assert.equal(missing.status, 404);
});

test('invalid list filters and operator-style query keys are rejected', async () => {
  const badRole = await harness.request('/users?role=owner', { user: superAdmin });
  assert.equal(badRole.status, 400);
  const tooMany = await harness.request('/users?limit=1000', { user: superAdmin });
  assert.equal(tooMany.status, 400);
  const operator = await harness.request('/users?role[$ne]=student', { user: superAdmin });
  assert.equal(operator.status, 400);
  const badId = await harness.request('/users/not-an-id', { user: superAdmin });
  assert.equal(badId.status, 400);
});

test('deactivating a user blocks their existing access token and is audited', async () => {
  const target = await harness.addUser(ROLES.STUDENT, 'leaving');
  const beforeEntries = harness.auditModel.entries.length;

  const before = await harness.request('/users/me', { user: target });
  assert.equal(before.status, 200);

  const response = await harness.request(`/users/${target.id}/status`, {
    method: 'PATCH',
    user: superAdmin,
    body: { isActive: false, reason: 'Left the programme' }
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.isActive, false);

  const blocked = await harness.request('/users/me', { user: target });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, ErrorCodes.ACCOUNT_DEACTIVATED);

  const entries = await harness.waitForAudit(beforeEntries + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'users.status_change');
  assert.equal(entry.actorId, superAdmin.id);
  assert.equal(entry.targetId, target.id);
  assert.equal(entry.outcome, 'success');
  assert.equal(entry.metadata.category, 'account');
  assert.deepEqual(entry.metadata.before, { isActive: true });
  assert.deepEqual(entry.metadata.after, { isActive: false });
  assert.equal(entry.metadata.reason, 'Left the programme');

  const restored = await harness.request(`/users/${target.id}/status`, {
    method: 'PATCH',
    user: superAdmin,
    body: { isActive: true }
  });
  assert.equal(restored.status, 200);
  const again = await harness.request('/users/me', { user: target });
  assert.equal(again.status, 200);
});

test('the Super Admin account cannot be deactivated and the attempt is audited as a failure', async () => {
  const beforeEntries = harness.auditModel.entries.length;
  const response = await harness.request(`/users/${superAdmin.id}/status`, {
    method: 'PATCH',
    user: superAdmin,
    body: { isActive: false }
  });
  assert.equal(response.status, 403);
  assert.equal(superAdmin.isActive, true);

  const entries = await harness.waitForAudit(beforeEntries + 1);
  const entry = entries.at(-1);
  assert.equal(entry.action, 'users.status_change');
  assert.equal(entry.outcome, 'failure');
  assert.equal(entry.statusCode, 403);
});

test('status body is validated', async () => {
  const response = await harness.request(`/users/${student.id}/status`, {
    method: 'PATCH',
    user: superAdmin,
    body: { isActive: 'no' }
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
});

test('promotion and demotion apply at once, are audited and appear in the history', async () => {
  const target = await harness.addUser(ROLES.STUDENT, 'future-admin');
  const beforeEntries = harness.auditModel.entries.length;

  const forbiddenBefore = await harness.request('/admin/settings', { user: target });
  assert.equal(forbiddenBefore.status, 403);

  const promoted = await harness.request(`/users/${target.id}/role`, {
    method: 'PATCH',
    user: superAdmin,
    body: { role: ROLES.SUB_ADMIN, reason: 'Runs operations' }
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.role, ROLES.SUB_ADMIN);
  assert.equal(promoted.body.change.category, 'promotion');

  const allowedNow = await harness.request('/admin/settings', { user: target });
  assert.equal(allowedNow.status, 200);

  const demoted = await harness.request(`/users/${target.id}/role`, {
    method: 'PATCH',
    user: superAdmin,
    body: { role: ROLES.STUDENT }
  });
  assert.equal(demoted.status, 200);
  assert.equal(demoted.body.change.category, 'demotion');

  const forbiddenAgain = await harness.request('/admin/settings', { user: target });
  assert.equal(forbiddenAgain.status, 403);

  const entries = await harness.waitForAudit(beforeEntries + 2);
  const [promotion, demotion] = entries.slice(-2);
  assert.equal(promotion.action, 'users.role_change');
  assert.equal(promotion.metadata.category, 'promotion');
  assert.deepEqual(promotion.metadata.before, { role: ROLES.STUDENT });
  assert.deepEqual(promotion.metadata.after, { role: ROLES.SUB_ADMIN });
  assert.equal(promotion.metadata.reason, 'Runs operations');
  assert.equal(demotion.metadata.category, 'demotion');

  const history = await harness.request(`/admin/role-changes?targetId=${target.id}`, { user: superAdmin });
  assert.equal(history.status, 200);
  assert.equal(history.body.total, 2);
  assert.deepEqual(
    history.body.changes.map((change) => change.category),
    ['demotion', 'promotion']
  );
  assert.equal(history.body.changes[1].actor.fullName, 'Test root');
  assert.equal(history.body.changes[1].target.email, 'future-admin@example.com');
});

test('role validation: super_admin and unknown roles cannot be assigned', async () => {
  for (const role of [ROLES.SUPER_ADMIN, 'owner', undefined]) {
    const response = await harness.request(`/users/${student.id}/role`, {
      method: 'PATCH',
      user: superAdmin,
      body: role === undefined ? {} : { role }
    });
    assert.equal(response.status, 400, String(role));
  }
  assert.equal(student.role, ROLES.STUDENT);
});

test('a Sub Admin cannot promote or demote anyone, including themself', async () => {
  const attempt = await harness.request(`/users/${subAdmin.id}/role`, {
    method: 'PATCH',
    user: subAdmin,
    body: { role: ROLES.STUDENT }
  });
  assert.equal(attempt.status, 403);
  assert.equal(subAdmin.role, ROLES.SUB_ADMIN);

  const promote = await harness.request(`/users/${student.id}/role`, {
    method: 'PATCH',
    user: subAdmin,
    body: { role: ROLES.SUB_ADMIN }
  });
  assert.equal(promote.status, 403);
  assert.equal(student.role, ROLES.STUDENT);
});

test('the Super Admin cannot change their own role', async () => {
  const response = await harness.request(`/users/${superAdmin.id}/role`, {
    method: 'PATCH',
    user: superAdmin,
    body: { role: ROLES.STUDENT }
  });
  assert.equal(response.status, 403);
  assert.equal(superAdmin.role, ROLES.SUPER_ADMIN);
});
