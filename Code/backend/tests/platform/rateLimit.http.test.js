import '../helpers/rateLimitEnv.js';
import '../helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from '../helpers/httpHarness.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';

let harness;

before(async () => {
  harness = await startHarness();
});

after(async () => {
  await harness.close();
});

test('sign-in and registration are limited per client address', async () => {
  const attempts = [];
  for (let count = 0; count < 4; count += 1) {
    attempts.push(await harness.request('/auth/register', { method: 'POST', body: {} }));
  }

  assert.deepEqual(
    attempts.map((attempt) => attempt.status),
    [400, 400, 400, 429]
  );

  const blocked = attempts[3];
  assert.equal(blocked.body.error.code, ErrorCodes.RATE_LIMITED);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal(blocked.headers.get('ratelimit-remaining'), '0');
  assert.equal(blocked.body.error.details.retryAfterSeconds > 0, true);
});

test('login shares the same limit and other routes are unaffected', async () => {
  const login = await harness.request('/auth/login', { method: 'POST', body: {} });
  assert.equal(login.status, 429);

  const health = await harness.request('/health/live');
  assert.equal(health.status, 200);
});
