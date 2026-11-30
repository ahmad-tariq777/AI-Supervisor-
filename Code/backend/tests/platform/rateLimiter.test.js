import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRateLimiter,
  keyByIp,
  keyByUserOrIp
} from '../../src/middleware/rateLimiter.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';

function createClock(start = 1_000_000) {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    }
  };
}

function exchange(overrides = {}) {
  const headers = {};
  const req = { ip: '10.0.0.1', path: '/api/v1/x', ...overrides };
  const res = { setHeader: (name, value) => (headers[name] = value) };
  return { req, res, headers };
}

function hit(limiter, overrides) {
  const { req, res, headers } = exchange(overrides);
  let error = null;
  let passed = false;
  limiter(req, res, (err) => {
    if (err) error = err;
    else passed = true;
  });
  return { error, passed, headers };
}

test('requests under the limit pass and report the remaining quota', () => {
  const clock = createClock();
  const limiter = createRateLimiter({ windowMs: 60000, max: 3, now: clock.now });

  const first = hit(limiter);
  assert.equal(first.passed, true);
  assert.equal(first.headers['RateLimit-Limit'], '3');
  assert.equal(first.headers['RateLimit-Remaining'], '2');
  assert.equal(first.headers['RateLimit-Reset'], '60');

  assert.equal(hit(limiter).headers['RateLimit-Remaining'], '1');
  assert.equal(hit(limiter).headers['RateLimit-Remaining'], '0');
});

test('the request over the limit is rejected with a retry time', () => {
  const clock = createClock();
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, now: clock.now });

  hit(limiter);
  hit(limiter);
  clock.advance(10_000);
  const blocked = hit(limiter);

  assert.equal(blocked.passed, false);
  assert.equal(blocked.error.code, ErrorCodes.RATE_LIMITED);
  assert.equal(blocked.error.status, 429);
  assert.deepEqual(blocked.error.details, { retryAfterSeconds: 50 });
  assert.equal(blocked.headers['Retry-After'], '50');
  assert.equal(blocked.headers['RateLimit-Remaining'], '0');
});

test('the quota comes back when the window ends', () => {
  const clock = createClock();
  const limiter = createRateLimiter({ windowMs: 60000, max: 1, now: clock.now });

  assert.equal(hit(limiter).passed, true);
  assert.equal(hit(limiter).passed, false);
  clock.advance(60000);
  assert.equal(hit(limiter).passed, true);
});

test('each client has its own quota', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 1 });

  assert.equal(hit(limiter, { ip: '10.0.0.1' }).passed, true);
  assert.equal(hit(limiter, { ip: '10.0.0.2' }).passed, true);
  assert.equal(hit(limiter, { ip: '10.0.0.1' }).passed, false);
});

test('keyByUserOrIp separates users behind the same address', () => {
  assert.equal(keyByIp({ ip: '1.1.1.1' }), 'ip:1.1.1.1');
  assert.equal(keyByUserOrIp({ ip: '1.1.1.1' }), 'ip:1.1.1.1');
  assert.equal(keyByUserOrIp({ ip: '1.1.1.1', user: { id: 'u1' } }), 'user:u1');

  const limiter = createRateLimiter({ windowMs: 60000, max: 1, keyGenerator: keyByUserOrIp });
  assert.equal(hit(limiter, { user: { id: 'u1' } }).passed, true);
  assert.equal(hit(limiter, { user: { id: 'u2' } }).passed, true);
  assert.equal(hit(limiter, { user: { id: 'u1' } }).passed, false);
});

test('skipped and disabled limiters never block', () => {
  const skipping = createRateLimiter({
    windowMs: 60000,
    max: 1,
    skip: (req) => req.path.startsWith('/api/v1/health/')
  });
  for (let count = 0; count < 5; count += 1) {
    assert.equal(hit(skipping, { path: '/api/v1/health/live' }).passed, true);
  }

  const disabled = createRateLimiter({ windowMs: 60000, max: 1, enabled: false });
  for (let count = 0; count < 5; count += 1) {
    assert.equal(hit(disabled).passed, true);
  }
});

test('a custom message is used for the rejection', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 1, message: 'Slow down' });
  hit(limiter);
  assert.equal(hit(limiter).error.message, 'Slow down');
});

test('expired entries are removed and the store stays bounded', () => {
  const clock = createClock();
  const limiter = createRateLimiter({ windowMs: 1000, max: 5, maxKeys: 3, now: clock.now });

  hit(limiter, { ip: 'a' });
  hit(limiter, { ip: 'b' });
  assert.equal(limiter.size(), 2);

  clock.advance(1000);
  hit(limiter, { ip: 'c' });
  assert.equal(limiter.size(), 1);

  hit(limiter, { ip: 'd' });
  hit(limiter, { ip: 'e' });
  hit(limiter, { ip: 'f' });
  assert.ok(limiter.size() <= 3);

  limiter.reset();
  assert.equal(limiter.size(), 0);
});

test('invalid settings are refused', () => {
  assert.throws(() => createRateLimiter({ windowMs: 0, max: 1 }), TypeError);
  assert.throws(() => createRateLimiter({ windowMs: 1000, max: 0 }), TypeError);
  assert.throws(() => createRateLimiter({ windowMs: 1000, max: 1.5 }), TypeError);
});
