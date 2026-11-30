import '../helpers/env.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  createAuditService,
  sanitizeMetadata
} from '../../src/modules/admin/audit.service.js';
import { createAuditLogger, setAuditContext } from '../../src/middleware/auditLogger.js';
import { AUDIT_ACTION } from '../../src/shared/constants/auditActions.js';
import { createFakeAuditModel } from '../helpers/fakeAuditModel.js';

const silentLog = { error() {}, warn() {}, info() {}, debug() {} };

let model;
let service;

beforeEach(() => {
  model = createFakeAuditModel();
  service = createAuditService({ auditModel: model, log: silentLog });
});

test('sanitizeMetadata redacts secrets and drops operator keys', () => {
  const clean = sanitizeMetadata({
    email: 'a@example.com',
    password: 'hunter2',
    nested: { refreshToken: 'abc', passwordHash: 'x', keep: 1 },
    $where: 'bad',
    'a.b': 'bad'
  });

  assert.equal(clean.email, 'a@example.com');
  assert.equal(clean.password, '[REDACTED]');
  assert.equal(clean.nested.refreshToken, '[REDACTED]');
  assert.equal(clean.nested.passwordHash, '[REDACTED]');
  assert.equal(clean.nested.keep, 1);
  assert.equal('$where' in clean, false);
  assert.equal('a.b' in clean, false);
});

test('sanitizeMetadata limits size and depth and keeps the data JSON-safe', () => {
  const long = sanitizeMetadata({ text: 'x'.repeat(2000), list: Array.from({ length: 80 }, (_, i) => i) });
  assert.equal(long.text.length, 501);
  assert.equal(long.list.length, 50);

  const deep = sanitizeMetadata({ a: { b: { c: { d: { e: 1 } } } } });
  assert.equal(deep.a.b.c.d, '[TRUNCATED]');

  const odd = sanitizeMetadata({ fn: () => 1, nan: Number.NaN, when: new Date(Date.UTC(2026, 0, 1)) });
  assert.equal(odd.fn, null);
  assert.equal(odd.nan, null);
  assert.equal(odd.when, '2026-01-01T00:00:00.000Z');
});

test('record stores a normalised, sanitised entry', async () => {
  const entry = await service.record({
    actorId: 'user-1',
    actorRole: 'student',
    action: AUDIT_ACTION.PROFILE_UPDATE,
    targetType: 'user',
    targetId: 'user-1',
    outcome: 'failure',
    statusCode: 400,
    requestId: 'req-12345678',
    ipAddress: '10.0.0.1',
    userAgent: 'jest',
    metadata: { token: 'secret', fields: ['fullName'] }
  });

  assert.equal(entry.action, 'users.profile_update');
  assert.equal(entry.outcome, 'failure');
  assert.equal(entry.metadata.token, '[REDACTED]');
  assert.deepEqual(entry.metadata.fields, ['fullName']);
  assert.equal(model.entries.length, 1);
});

test('record defaults to success and refuses an entry without an action', async () => {
  const entry = await service.record({ action: 'x.y' });
  assert.equal(entry.outcome, 'success');
  assert.equal(entry.actorId, null);
  await assert.rejects(() => service.record({}), TypeError);
});

test('recordSafely never throws when the write fails', async () => {
  model.failNextWrite = true;
  assert.equal(await service.recordSafely({ action: 'x.y' }), null);
  assert.equal(model.entries.length, 0);
  assert.ok(await service.recordSafely({ action: 'x.y' }));
});

test('list filters entries and returns the newest first', async () => {
  await service.record({ actorId: 'a', action: 'one' });
  await service.record({ actorId: 'b', action: 'two' });
  await service.record({ actorId: 'a', action: 'three', outcome: 'failure' });

  const everything = await service.list();
  assert.deepEqual(
    everything.entries.map((entry) => entry.action),
    ['three', 'two', 'one']
  );

  const byActor = await service.list({ actorId: 'a' });
  assert.equal(byActor.total, 2);

  const failures = await service.list({ outcome: 'failure' });
  assert.deepEqual(failures.entries.map((entry) => entry.action), ['three']);
});

function createExchange({ statusCode = 200, user, params = {}, body = {}, project } = {}) {
  const res = Object.assign(new EventEmitter(), { statusCode, locals: {} });
  const req = {
    id: 'req-12345678',
    ip: '127.0.0.1',
    user,
    params,
    body,
    project,
    get: (name) => (name === 'user-agent' ? 'test-agent' : undefined),
    log: silentLog
  };
  return { req, res };
}

function createRecorder() {
  const calls = [];
  return {
    calls,
    recordSafely: async (entry) => {
      calls.push(entry);
    }
  };
}

test('auditLogger records after the response finishes', () => {
  const recorder = createRecorder();
  const auditLogger = createAuditLogger({ auditService: recorder });
  const { req, res } = createExchange({ user: { id: 'u1', role: 'student' }, params: { id: 'p1' } });

  let nextCalls = 0;
  auditLogger({ action: AUDIT_ACTION.PROJECT_CREATE, targetType: 'project' })(req, res, () => {
    nextCalls += 1;
  });

  assert.equal(nextCalls, 1);
  assert.equal(recorder.calls.length, 0);

  res.emit('finish');

  assert.equal(recorder.calls.length, 1);
  const [entry] = recorder.calls;
  assert.equal(entry.action, 'projects.create');
  assert.equal(entry.actorId, 'u1');
  assert.equal(entry.actorRole, 'student');
  assert.equal(entry.targetType, 'project');
  assert.equal(entry.targetId, 'p1');
  assert.equal(entry.outcome, 'success');
  assert.equal(entry.statusCode, 200);
  assert.equal(entry.requestId, 'req-12345678');
  assert.equal(entry.ipAddress, '127.0.0.1');
  assert.equal(entry.userAgent, 'test-agent');
});

test('auditLogger marks error responses as failures and can skip them', () => {
  const recorder = createRecorder();
  const auditLogger = createAuditLogger({ auditService: recorder });

  const failing = createExchange({ statusCode: 401 });
  auditLogger({ action: 'auth.login' })(failing.req, failing.res, () => {});
  failing.res.emit('finish');
  assert.equal(recorder.calls[0].outcome, 'failure');
  assert.equal(recorder.calls[0].statusCode, 401);

  const skipped = createExchange({ statusCode: 500 });
  auditLogger({ action: 'auth.login', recordFailures: false })(skipped.req, skipped.res, () => {});
  skipped.res.emit('finish');
  assert.equal(recorder.calls.length, 1);
});

test('auditLogger prefers the context set by the controller', () => {
  const recorder = createRecorder();
  const auditLogger = createAuditLogger({ auditService: recorder });
  const { req, res } = createExchange({ body: { email: 'a@example.com' } });

  auditLogger({
    action: 'auth.login',
    targetType: 'user',
    resolve: (request) => ({ metadata: { email: request.body.email } })
  })(req, res, () => {});

  setAuditContext(res, {
    actor: { id: 'u9', role: 'supervisor' },
    targetId: 'u9',
    metadata: { extra: true }
  });
  res.emit('finish');

  const [entry] = recorder.calls;
  assert.equal(entry.actorId, 'u9');
  assert.equal(entry.actorRole, 'supervisor');
  assert.equal(entry.targetId, 'u9');
  assert.deepEqual(entry.metadata, { email: 'a@example.com', extra: true });
});

test('auditLogger links the entry to the project in the request', () => {
  const recorder = createRecorder();
  const auditLogger = createAuditLogger({ auditService: recorder });
  const { req, res } = createExchange({ project: { id: 'proj-1' } });

  auditLogger({ action: 'x.y' })(req, res, () => {});
  res.emit('finish');

  assert.equal(recorder.calls[0].projectId, 'proj-1');
});

test('auditLogger survives a failing resolver and rejects a missing action', () => {
  const recorder = createRecorder();
  const auditLogger = createAuditLogger({ auditService: recorder });
  const { req, res } = createExchange();

  auditLogger({
    action: 'x.y',
    resolve: () => {
      throw new Error('boom');
    }
  })(req, res, () => {});
  res.emit('finish');

  assert.equal(recorder.calls.length, 1);
  assert.throws(() => auditLogger({}), TypeError);
});
