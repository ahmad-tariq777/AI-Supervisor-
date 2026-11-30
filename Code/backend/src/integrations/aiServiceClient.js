import { env } from '../config/env.js';
import { AppError } from '../shared/errors/AppError.js';
import { ErrorCodes } from '../shared/errors/errorCodes.js';
import { logger as defaultLogger } from '../shared/utils/logger.js';

const PATH_PATTERN = /^\/v1\/[a-z0-9/_-]+$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,59}$/;
const HEALTH_TIMEOUT_MS = 5000;
const PROBE_TIMEOUT_MS = 30000;
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

export class AiServiceError extends AppError {
  constructor(reason, message, { retryable, status, serviceCode, cause } = {}) {
    super(
      retryable ? ErrorCodes.AI_SERVICE_UNAVAILABLE : ErrorCodes.AI_JOB_FAILED,
      message,
      { cause }
    );
    this.name = 'AiServiceError';
    this.reason = reason;
    this.retryable = Boolean(retryable);
    this.upstreamStatus = status ?? null;
    this.serviceCode = serviceCode ?? null;
  }
}

function serviceCodeFrom(body) {
  const code = body?.error?.code;
  return typeof code === 'string' && ERROR_CODE_PATTERN.test(code) ? code : null;
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function withTimeout(timeoutMs, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('The operation timed out', 'TimeoutError'));
  }, timeoutMs);
  const combined = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
  return { signal: combined, clear: () => clearTimeout(timer) };
}

export function createAiServiceClient({
  baseUrl,
  serviceKey,
  timeoutMs = 300000,
  fetchImpl = globalThis.fetch,
  log = defaultLogger
}) {
  if (!baseUrl) throw new TypeError('aiServiceClient needs a baseUrl');
  if (!serviceKey) throw new TypeError('aiServiceClient needs a serviceKey');
  const root = baseUrl.replace(/\/+$/, '');

  async function send(path, { method, body, requestId, timeout, signal }) {
    const headers = { Accept: 'application/json', 'X-Service-Key': serviceKey };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (requestId && REQUEST_ID_PATTERN.test(requestId)) headers['X-Request-Id'] = requestId;

    const guard = withTimeout(timeout, signal);
    try {
      const response = await fetchImpl(`${root}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: guard.signal
      });
      const text = await response.text();
      return { status: response.status, ok: response.ok, text };
    } catch (cause) {
      if (cause?.name === 'TimeoutError') {
        throw new AiServiceError('timeout', 'The AI service did not answer in time', {
          retryable: true,
          cause
        });
      }
      if (cause?.name === 'AbortError') {
        throw new AiServiceError('aborted', 'The AI request was cancelled', {
          retryable: false,
          cause
        });
      }
      throw new AiServiceError('unreachable', 'The AI service could not be reached', {
        retryable: true,
        cause
      });
    } finally {
      guard.clear();
    }
  }

  async function call(path, envelope, { signal } = {}) {
    if (typeof path !== 'string' || !PATH_PATTERN.test(path)) {
      throw new TypeError('AI service path must start with /v1/');
    }

    const { status, ok, text } = await send(path, {
      method: 'POST',
      body: envelope,
      requestId: envelope?.requestId,
      timeout: timeoutMs,
      signal
    });
    const body = parseJson(text);

    if (!ok) {
      const serviceCode = serviceCodeFrom(body);
      const retryable = RETRYABLE_STATUSES.has(status);
      const reason = status === 401 ? 'service_key_rejected' : retryable ? 'unavailable' : 'rejected';
      if (status === 401) log.error('ai_service.key_rejected', { path });
      else log.warn('ai_service.call_failed', { path, status, serviceCode, retryable });
      throw new AiServiceError(
        reason,
        retryable ? 'The AI service is temporarily unavailable' : 'The AI service rejected the request',
        { retryable, status, serviceCode }
      );
    }

    if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
      log.warn('ai_service.invalid_response', { path, status });
      throw new AiServiceError('invalid_response', 'The AI service returned an unreadable response', {
        retryable: false,
        status
      });
    }
    return body;
  }

  async function health({ probe = false, signal } = {}) {
    try {
      const { status, text } = await send(probe ? '/health?probe=true' : '/health', {
        method: 'GET',
        timeout: probe ? PROBE_TIMEOUT_MS : HEALTH_TIMEOUT_MS,
        signal
      });
      const body = parseJson(text);
      const valid = body !== undefined && body !== null && typeof body === 'object';
      return {
        reachable: valid,
        healthy: valid && status === 200 && body.status === 'ok',
        status: valid ? (body.status ?? null) : null,
        ollama: valid ? (body.ollama ?? null) : null
      };
    } catch (err) {
      log.warn('ai_service.health_failed', { reason: err.reason });
      return { reachable: false, healthy: false, status: null, ollama: null };
    }
  }

  return { call, health };
}

export const aiServiceClient = createAiServiceClient({
  baseUrl: env.AI_SERVICE_URL,
  serviceKey: env.AI_SERVICE_KEY,
  timeoutMs: env.AI_SERVICE_TIMEOUT_MS
});
