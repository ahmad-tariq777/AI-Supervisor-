import '../helpers/env.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationsService } from '../../src/modules/notifications/notifications.service.js';
import { NOTIFICATION_TYPE } from '../../src/shared/constants/notificationTypes.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { createFakeNotificationModel } from '../helpers/fakeNotificationModel.js';

let model;
let clock;
let service;

beforeEach(() => {
  model = createFakeNotificationModel();
  clock = 0;
  service = createNotificationsService({
    notificationModel: model,
    now: () => new Date(Date.UTC(2026, 5, 1, 0, 0, (clock += 1)))
  });
});

const base = (overrides = {}) => ({
  userId: 'user-1',
  type: NOTIFICATION_TYPE.SYSTEM,
  title: 'Hello',
  message: 'A message',
  ...overrides
});

test('create stores an unread notification and returns its public shape', async () => {
  const created = await service.create(base({ projectId: 'p1', link: '/projects/p1' }));

  assert.equal(created.read, false);
  assert.equal(created.readAt, null);
  assert.equal(created.title, 'Hello');
  assert.equal(created.projectId, 'p1');
  assert.equal(created.link, '/projects/p1');
  assert.equal('userId' in created, false);
  assert.equal(model.notifications.length, 1);
});

test('create rejects bad input from calling modules', async () => {
  const bad = [
    base({ userId: undefined }),
    base({ type: 'unknown' }),
    base({ title: '   ' }),
    base({ message: '' }),
    base({ link: 'https://evil.example.com' }),
    base({ link: '//evil.example.com' }),
    base({ link: 'javascript:alert(1)' })
  ];
  for (const input of bad) {
    await assert.rejects(() => service.create(input), TypeError);
  }
  assert.equal(model.notifications.length, 0);
});

test('create trims text and shortens text that is too long', async () => {
  const created = await service.create(base({ title: '  Spaced  ', message: 'x'.repeat(900) }));
  assert.equal(created.title, 'Spaced');
  assert.equal(created.message.length, 500);
});

test('createMany stores one notification per recipient', async () => {
  assert.deepEqual(await service.createMany([]), []);
  const created = await service.createMany([base({ userId: 'a' }), base({ userId: 'b' })]);
  assert.equal(created.length, 2);
  assert.equal(model.notifications.length, 2);
});

test('list returns only the caller notifications, newest first, with the unread count', async () => {
  await service.create(base({ title: 'first' }));
  await service.create(base({ title: 'second' }));
  await service.create(base({ userId: 'user-2', title: 'someone else' }));

  const result = await service.list('user-1');

  assert.deepEqual(
    result.notifications.map((item) => item.title),
    ['second', 'first']
  );
  assert.equal(result.total, 2);
  assert.equal(result.unreadCount, 2);
});

test('list paginates and can show unread notifications only', async () => {
  for (let index = 1; index <= 5; index += 1) {
    await service.create(base({ title: `n${index}` }));
  }
  const all = await service.list('user-1');
  await service.markRead('user-1', all.notifications[0].id);

  const pageTwo = await service.list('user-1', { page: 2, limit: 2 });
  assert.deepEqual(
    pageTwo.notifications.map((item) => item.title),
    ['n3', 'n2']
  );
  assert.equal(pageTwo.total, 5);

  const unread = await service.list('user-1', { status: 'unread' });
  assert.equal(unread.total, 4);
  assert.equal(unread.notifications.every((item) => !item.read), true);
  assert.equal(unread.unreadCount, 4);
});

test('unreadCount counts only the caller unread notifications', async () => {
  await service.create(base());
  await service.create(base());
  await service.create(base({ userId: 'user-2' }));
  assert.equal(await service.unreadCount('user-1'), 2);

  const [first] = (await service.list('user-1')).notifications;
  await service.markRead('user-1', first.id);
  assert.equal(await service.unreadCount('user-1'), 1);
});

test('markRead sets the read time once and is safe to repeat', async () => {
  const created = await service.create(base());

  const first = await service.markRead('user-1', created.id);
  assert.equal(first.read, true);
  const stamp = first.readAt;

  const second = await service.markRead('user-1', created.id);
  assert.equal(second.read, true);
  assert.deepEqual(second.readAt, stamp);
});

test('markRead cannot touch another user notification', async () => {
  const created = await service.create(base({ userId: 'user-2' }));

  await assert.rejects(
    () => service.markRead('user-1', created.id),
    (err) => err.code === ErrorCodes.NOT_FOUND
  );
  assert.equal(model.notifications[0].readAt, null);
});

test('markRead reports a missing notification as not found', async () => {
  await assert.rejects(
    () => service.markRead('user-1', '0'.repeat(24)),
    (err) => err.code === ErrorCodes.NOT_FOUND
  );
});

test('markAllRead only changes the caller unread notifications', async () => {
  await service.create(base());
  await service.create(base());
  await service.create(base({ userId: 'user-2' }));

  const result = await service.markAllRead('user-1');

  assert.deepEqual(result, { updated: 2 });
  assert.equal(await service.unreadCount('user-1'), 0);
  assert.equal(await service.unreadCount('user-2'), 1);
  assert.deepEqual(await service.markAllRead('user-1'), { updated: 0 });
});
