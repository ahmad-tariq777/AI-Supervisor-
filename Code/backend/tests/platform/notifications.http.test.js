import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { NOTIFICATION_TYPE } from '../../src/shared/constants/notificationTypes.js';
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

const seed = (userId, title) =>
  harness.notificationModel.create({
    userId,
    type: NOTIFICATION_TYPE.SYSTEM,
    title,
    message: `${title} message`
  });

test('every notification endpoint requires a signed-in user', async () => {
  const id = '0'.repeat(24);
  for (const [method, path] of [
    ['GET', '/notifications'],
    ['GET', '/notifications/unread-count'],
    ['PATCH', '/notifications/read-all'],
    ['PATCH', `/notifications/${id}/read`]
  ]) {
    const response = await harness.request(path, { method });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.body.error.code, ErrorCodes.AUTH_REQUIRED);
  }
});

test('every human role can read its own notifications', async () => {
  for (const role of [ROLES.STUDENT, ROLES.SUPERVISOR, ROLES.SUB_ADMIN, ROLES.SUPER_ADMIN]) {
    const user = await harness.addUser(role, `role-${role}`);
    await seed(user.id, `for ${role}`);
    const response = await harness.request('/notifications', { user });
    assert.equal(response.status, 200);
    assert.equal(response.body.notifications.length, 1);
    assert.equal(response.body.notifications[0].title, `for ${role}`);
  }
});

test('the list is scoped to the caller and carries the unread count', async () => {
  await seed(student.id, 'mine');
  await seed(other.id, 'not mine');

  const response = await harness.request('/notifications', { user: student });

  assert.equal(response.status, 200);
  assert.deepEqual(
    response.body.notifications.map((item) => item.title),
    ['mine']
  );
  assert.equal(response.body.unreadCount, 1);
  assert.equal('userId' in response.body.notifications[0], false);
});

test('the unread count and read status filter work', async () => {
  const count = await harness.request('/notifications/unread-count', { user: student });
  assert.equal(count.status, 200);
  assert.equal(count.body.unreadCount, 1);

  const unread = await harness.request('/notifications?status=unread&limit=5', { user: student });
  assert.equal(unread.status, 200);
  assert.equal(unread.body.limit, 5);
});

test('list query values are validated', async () => {
  for (const query of ['page=0', 'limit=500', 'status=other', 'unknown=1']) {
    const response = await harness.request(`/notifications?${query}`, { user: student });
    assert.equal(response.status, 400, query);
    assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  }
});

test('a user can mark their own notification as read', async () => {
  const created = await seed(student.id, 'to read');
  const response = await harness.request(`/notifications/${created.id}/read`, {
    method: 'PATCH',
    user: student
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.notification.read, true);

  const again = await harness.request(`/notifications/${created.id}/read`, {
    method: 'PATCH',
    user: student
  });
  assert.equal(again.status, 200);
});

test('a user cannot read another user notification', async () => {
  const created = await seed(other.id, 'private');
  const response = await harness.request(`/notifications/${created.id}/read`, {
    method: 'PATCH',
    user: student
  });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, ErrorCodes.NOT_FOUND);
  assert.equal(created.readAt, null);
});

test('a malformed notification id is rejected', async () => {
  const response = await harness.request('/notifications/not-an-id/read', {
    method: 'PATCH',
    user: student
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
});

test('mark all as read clears only the caller unread notifications', async () => {
  const mine = await harness.addUser(ROLES.STUDENT, 'bulk-mine');
  const theirs = await harness.addUser(ROLES.STUDENT, 'bulk-theirs');
  await seed(mine.id, 'a');
  await seed(mine.id, 'b');
  const kept = await seed(theirs.id, 'c');

  const response = await harness.request('/notifications/read-all', { method: 'PATCH', user: mine });

  assert.equal(response.status, 200);
  assert.equal(response.body.updated, 2);
  assert.equal(kept.readAt, null);

  const count = await harness.request('/notifications/unread-count', { user: mine });
  assert.equal(count.body.unreadCount, 0);
});
