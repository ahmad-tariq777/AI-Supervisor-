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

test('responses carry security headers and a request id', async () => {
  const response = await harness.request('/health/live');

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(response.headers.get('x-request-id'), /^[A-Za-z0-9._-]{8,64}$/);
});

test('a valid incoming request id is kept and a bad one is replaced', async () => {
  const kept = await harness.request('/health/live', { headers: { 'x-request-id': 'trace-12345678' } });
  assert.equal(kept.headers.get('x-request-id'), 'trace-12345678');

  const replaced = await harness.request('/health/live', { headers: { 'x-request-id': 'bad id!' } });
  assert.notEqual(replaced.headers.get('x-request-id'), 'bad id!');
});

test('CORS allows only the configured frontend origin', async () => {
  const allowed = await harness.request('/health/live', {
    headers: { origin: 'http://localhost:5173' }
  });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  assert.match(allowed.headers.get('access-control-expose-headers'), /X-Request-Id/i);

  const foreign = await harness.request('/health/live', {
    headers: { origin: 'https://evil.example.com' }
  });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
});

test('a request body over the size limit is refused', async () => {
  const response = await harness.request('/auth/login', {
    method: 'POST',
    body: { email: 'a@example.com', password: 'x'.repeat(2 * 1024 * 1024) }
  });

  assert.equal(response.status, 413);
  assert.equal(response.body.error.code, ErrorCodes.PAYLOAD_TOO_LARGE);
});

test('a malformed JSON body gets a safe validation error', async () => {
  const response = await fetchRaw('/auth/login', '{"email":');
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, ErrorCodes.VALIDATION_ERROR);
  assert.equal(JSON.stringify(response.body).includes('Unexpected'), false);
});

test('an unknown route returns the standard error format', async () => {
  const response = await harness.request('/nothing-here');
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, ErrorCodes.NOT_FOUND);
  assert.ok(response.body.error.requestId);
});

async function fetchRaw(path, rawBody) {
  const base = harness.baseUrl;
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: rawBody
  });
  return { status: response.status, body: await response.json() };
}
