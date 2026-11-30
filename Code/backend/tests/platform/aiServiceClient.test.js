import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AiServiceError, createAiServiceClient } from '../../src/integrations/aiServiceClient.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';

const KEY = 'unit-test-service-key';
const silent = { info() {}, warn() {}, error() {}, debug() {} };

function respond(status, body) {
  return async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

function clientWith(fetchImpl, options = {}) {
  return createAiServiceClient({
    baseUrl: 'http://ai.internal:8000/',
    serviceKey: KEY,
    fetchImpl,
    log: silent,
    ...options
  });
}

const envelope = { requestId: 'req-12345678', projectId: '0'.repeat(24), taskType: 'idea_generation' };

test('call posts the envelope with the service key and request id', async () => {
  let seen;
  const client = clientWith(async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ result: { ok: true } }), { status: 200 });
  });

  const body = await client.call('/v1/ideas/generate', envelope);

  assert.deepEqual(body, { result: { ok: true } });
  assert.equal(seen.url, 'http://ai.internal:8000/v1/ideas/generate');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers['X-Service-Key'], KEY);
  assert.equal(seen.init.headers['X-Request-Id'], envelope.requestId);
  assert.equal(seen.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(seen.init.body), envelope);
});

test('paths outside /v1/ are refused before any request is made', async () => {
  let called = false;
  const client = clientWith(async () => {
    called = true;
    return new Response('{}');
  });
  for (const path of ['/health', 'http://evil.example/v1/x', '/v1/../admin', '//v1/x', 'v1/x']) {
    await assert.rejects(client.call(path, envelope), TypeError, path);
  }
  assert.equal(called, false);
});

test('temporary upstream statuses are retryable', async () => {
  for (const status of [429, 500, 502, 503, 504]) {
    const client = clientWith(respond(status, { error: { code: 'INTERNAL_ERROR' } }));
    await assert.rejects(client.call('/v1/research', envelope), (err) => {
      assert.ok(err instanceof AiServiceError);
      assert.equal(err.retryable, true);
      assert.equal(err.code, ErrorCodes.AI_SERVICE_UNAVAILABLE);
      assert.equal(err.upstreamStatus, status);
      return true;
    });
  }
});

test('rejected requests are not retryable', async () => {
  for (const status of [400, 404, 422]) {
    const client = clientWith(respond(status, { detail: [] }));
    await assert.rejects(client.call('/v1/research', envelope), (err) => {
      assert.equal(err.retryable, false);
      assert.equal(err.code, ErrorCodes.AI_JOB_FAILED);
      assert.equal(err.reason, 'rejected');
      return true;
    });
  }
});

test('a rejected service key is reported without retry', async () => {
  const client = clientWith(
    respond(401, { error: { code: 'SERVICE_KEY_INVALID', message: 'A valid service key is required' } })
  );
  await assert.rejects(client.call('/v1/research', envelope), (err) => {
    assert.equal(err.reason, 'service_key_rejected');
    assert.equal(err.retryable, false);
    assert.equal(err.serviceCode, 'SERVICE_KEY_INVALID');
    return true;
  });
});

test('network failures and timeouts are retryable', async () => {
  const unreachable = clientWith(async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(unreachable.call('/v1/research', envelope), (err) => {
    assert.equal(err.reason, 'unreachable');
    assert.equal(err.retryable, true);
    return true;
  });

  const slow = clientWith(
    (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
    { timeoutMs: 30 }
  );
  await assert.rejects(slow.call('/v1/research', envelope), (err) => {
    assert.equal(err.reason, 'timeout');
    assert.equal(err.retryable, true);
    return true;
  });
});

test('a caller can cancel a request', async () => {
  const controller = new AbortController();
  const client = clientWith(
    (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      })
  );
  const pending = client.call('/v1/research', envelope, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (err) => {
    assert.equal(err.reason, 'aborted');
    assert.equal(err.retryable, false);
    return true;
  });
});

test('unreadable or non-object success bodies are rejected', async () => {
  for (const body of ['not json', '[]', 'null', '']) {
    const client = clientWith(respond(200, body));
    await assert.rejects(client.call('/v1/research', envelope), (err) => {
      assert.equal(err.reason, 'invalid_response');
      return true;
    });
  }
});

test('errors never carry the service key or upstream text', async () => {
  const client = clientWith(respond(500, `boom with ${KEY} and a stack trace`));
  await assert.rejects(client.call('/v1/research', envelope), (err) => {
    assert.equal(err.message.includes(KEY), false);
    assert.equal(JSON.stringify(err).includes(KEY), false);
    assert.equal(err.message.includes('stack trace'), false);
    return true;
  });
});

test('health reports a healthy service', async () => {
  const client = clientWith(
    respond(200, {
      status: 'ok',
      service: 'ai-service',
      ollama: { reachable: true, model: 'llama3.2:3b', modelInstalled: true, installedModels: [] }
    })
  );
  const result = await client.health();
  assert.equal(result.reachable, true);
  assert.equal(result.healthy, true);
  assert.equal(result.status, 'ok');
  assert.equal(result.ollama.modelInstalled, true);
});

test('health reports a degraded service as reachable but not healthy', async () => {
  const client = clientWith(
    respond(503, { status: 'degraded', service: 'ai-service', ollama: { reachable: false } })
  );
  const result = await client.health();
  assert.equal(result.reachable, true);
  assert.equal(result.healthy, false);
  assert.equal(result.status, 'degraded');
});

test('health reports an unreachable service without throwing', async () => {
  const client = clientWith(async () => {
    throw new TypeError('fetch failed');
  });
  assert.deepEqual(await client.health(), {
    reachable: false,
    healthy: false,
    status: null,
    ollama: null
  });
});

test('health asks for a probe only when requested', async () => {
  const urls = [];
  const client = clientWith(async (url) => {
    urls.push(url);
    return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
  });
  await client.health();
  await client.health({ probe: true });
  assert.deepEqual(urls, ['http://ai.internal:8000/health', 'http://ai.internal:8000/health?probe=true']);
});
