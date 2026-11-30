import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../../src/shared/errors/AppError.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import {
  errorHandler,
  normalizeError,
  notFoundHandler
} from '../../src/middleware/errorHandler.js';

function run(err, { headersSent = false, method = 'GET', url = '/api/v1/x?token=abc' } = {}) {
  const logs = [];
  const log = {
    error: (event, fields) => logs.push({ level: 'error', event, fields }),
    warn: (event, fields) => logs.push({ level: 'warn', event, fields })
  };
  const headers = {};
  const res = {
    headersSent,
    statusCode: null,
    payload: null,
    setHeader(name, value) {
      headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    }
  };
  const req = { id: 'req-12345678', method, originalUrl: url, log };
  let forwarded = null;
  errorHandler(err, req, res, (next) => {
    forwarded = next;
  });
  return { res, logs, headers, forwarded };
}

test('an unexpected error becomes a generic 500 without internals', () => {
  const cause = new Error('connect ECONNREFUSED 10.1.2.3:27017 password=hunter2');
  const { res, logs } = run(cause);

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.payload, {
    error: {
      code: ErrorCodes.INTERNAL_ERROR,
      message: 'Something went wrong',
      details: undefined,
      requestId: 'req-12345678'
    }
  });
  assert.equal(JSON.stringify(res.payload).includes('ECONNREFUSED'), false);
  assert.equal(JSON.stringify(res.payload).includes('stack'), false);

  assert.equal(logs[0].level, 'error');
  assert.equal(logs[0].fields.err, cause);
  assert.equal(logs[0].fields.path, '/api/v1/x');
});

test('server-side AppErrors never expose their details', () => {
  const err = new AppError(ErrorCodes.AI_SERVICE_UNAVAILABLE, 'The AI service is unavailable', {
    details: { url: 'http://10.0.0.5:8000', key: 'secret' }
  });
  const { res } = run(err);

  assert.equal(res.statusCode, 503);
  assert.equal(res.payload.error.message, 'The AI service is unavailable');
  assert.equal(res.payload.error.details, undefined);
});

test('client errors keep their message and details and are logged as warnings', () => {
  const err = AppError.validation('The request is not valid', [
    { source: 'body', field: 'title', message: 'Title is required' }
  ]);
  const { res, logs } = run(err);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.payload.error.details, [
    { source: 'body', field: 'title', message: 'Title is required' }
  ]);
  assert.equal(logs[0].level, 'warn');
});

test('responses are never cached', () => {
  assert.equal(run(AppError.notFound()).headers['Cache-Control'], 'no-store');
});

test('body parser errors map to safe client errors', () => {
  const tooLarge = normalizeError(Object.assign(new Error('raw'), { type: 'entity.too.large', status: 413 }));
  assert.equal(tooLarge.code, ErrorCodes.PAYLOAD_TOO_LARGE);
  assert.equal(tooLarge.status, 413);

  const badJson = normalizeError(Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed', status: 400 }));
  assert.equal(badJson.code, ErrorCodes.VALIDATION_ERROR);
  assert.equal(badJson.message, 'Request body is not valid JSON');

  const unsupported = normalizeError(Object.assign(new Error('unsupported charset "X"'), { type: 'charset.unsupported', status: 415 }));
  assert.equal(unsupported.code, ErrorCodes.VALIDATION_ERROR);
  assert.equal(unsupported.message, 'The request body could not be read');
});

test('database errors are translated without leaking schema details', () => {
  const validation = normalizeError(
    Object.assign(new Error('User validation failed'), {
      name: 'ValidationError',
      errors: { title: { path: 'title', message: 'Title is too short' } }
    })
  );
  assert.equal(validation.code, ErrorCodes.VALIDATION_ERROR);
  assert.deepEqual(validation.details, [
    { source: 'body', field: 'title', message: 'Title is too short' }
  ]);

  const cast = normalizeError(
    Object.assign(new Error('Cast to ObjectId failed for value "x" at path "_id"'), { name: 'CastError' })
  );
  assert.equal(cast.code, ErrorCodes.NOT_FOUND);
  assert.equal(cast.message, 'Resource not found');

  const duplicate = normalizeError(
    Object.assign(new Error('E11000 duplicate key error collection: db.users index: email_1'), {
      code: 11000,
      keyValue: { email: 'a@example.com' }
    })
  );
  assert.equal(duplicate.code, ErrorCodes.CONFLICT);
  assert.equal(duplicate.message, 'This record already exists');
  assert.equal(duplicate.details, undefined);
});

test('non-error values thrown by code are handled', () => {
  assert.equal(normalizeError('boom').code, ErrorCodes.INTERNAL_ERROR);
  assert.equal(normalizeError(undefined).code, ErrorCodes.INTERNAL_ERROR);
  assert.equal(run('boom').res.statusCode, 500);
});

test('the handler defers to Express when the response has started', () => {
  const failure = new Error('late');
  const { forwarded, res } = run(failure, { headersSent: true });
  assert.equal(forwarded, failure);
  assert.equal(res.statusCode, null);
});

test('unknown routes produce a not found error', () => {
  let received;
  notFoundHandler({ method: 'GET', path: '/nope' }, {}, (err) => {
    received = err;
  });
  assert.equal(received.code, ErrorCodes.NOT_FOUND);
  assert.equal(received.status, 404);
});
