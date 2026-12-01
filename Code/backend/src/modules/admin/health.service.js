import { env } from '../../config/env.js';
import { AI_JOB_STATUS } from '../../shared/constants/statuses.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { INTERACTION_OUTCOME } from '../aiGateway/aiInteractionLog.model.js';
import { HOUR_MS, summarizeAiInteractions } from './stats.service.js';

const OLLAMA_CHECK_TIMEOUT_MS = 5000;
const MAX_OLLAMA_RESPONSE_CHARS = 1_000_000;
const MAX_LISTED_MODELS = 50;
const RECENT_ERROR_LIMIT = 10;
const BYTES_PER_MB = 1024 * 1024;

export const HEALTH_STATUS = Object.freeze({
  OK: 'ok',
  DEGRADED: 'degraded',
  DOWN: 'down',
  DISABLED: 'disabled'
});

function modelIsInstalled(installed, wanted) {
  if (installed.includes(wanted)) return true;
  if (!wanted.includes(':')) return installed.includes(`${wanted}:latest`);
  return false;
}

export async function checkOllamaConnection({
  baseUrl,
  modelName,
  fetchImpl = globalThis.fetch,
  timeoutMs = OLLAMA_CHECK_TIMEOUT_MS
}) {
  const unreachable = { reachable: false, modelInstalled: false, installedModels: [] };
  try {
    const response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/api/tags`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) return unreachable;

    const text = await response.text();
    if (text.length > MAX_OLLAMA_RESPONSE_CHARS) return unreachable;
    const body = JSON.parse(text);

    const installedModels = (Array.isArray(body?.models) ? body.models : [])
      .map((item) => item?.name)
      .filter((name) => typeof name === 'string');

    return {
      reachable: true,
      modelInstalled: modelIsInstalled(installedModels, modelName),
      installedModels: installedModels.slice(0, MAX_LISTED_MODELS)
    };
  } catch {
    return unreachable;
  }
}

function cleanOllama(ollama) {
  if (!ollama || typeof ollama !== 'object') return null;
  const generation =
    ollama.generation && typeof ollama.generation === 'object'
      ? {
          ok: typeof ollama.generation.ok === 'boolean' ? ollama.generation.ok : null,
          busy: ollama.generation.busy === true,
          latencyMs: Number.isFinite(ollama.generation.latencyMs) ? ollama.generation.latencyMs : null
        }
      : null;
  return {
    reachable: ollama.reachable === true,
    model: typeof ollama.model === 'string' ? ollama.model : null,
    modelInstalled: ollama.modelInstalled === true,
    installedModels: (Array.isArray(ollama.installedModels) ? ollama.installedModels : [])
      .filter((name) => typeof name === 'string')
      .slice(0, MAX_LISTED_MODELS),
    generation
  };
}

export function createHealthService({
  getDbStatus,
  aiClient,
  getAiConfig,
  jobModel,
  interactionLogModel,
  now = () => new Date(),
  uptimeSeconds = () => process.uptime(),
  memoryUsage = () => process.memoryUsage(),
  runtime = { nodeVersion: process.version, environment: env.NODE_ENV },
  log = defaultLogger
}) {
  function backendCheck() {
    const memory = memoryUsage();
    return {
      status: HEALTH_STATUS.OK,
      uptimeSeconds: Math.round(uptimeSeconds()),
      nodeVersion: runtime.nodeVersion,
      environment: runtime.environment,
      memory: {
        rssMb: Math.round((memory.rss / BYTES_PER_MB) * 10) / 10,
        heapUsedMb: Math.round((memory.heapUsed / BYTES_PER_MB) * 10) / 10
      }
    };
  }

  async function databaseCheck() {
    const database = await getDbStatus();
    return {
      status: database.connected ? HEALTH_STATUS.OK : HEALTH_STATUS.DOWN,
      connected: database.connected,
      state: database.state
    };
  }

  async function aiServiceCheck({ probe = false } = {}) {
    const config = await getAiConfig();
    const health = await aiClient.health({ probe });
    const ollama = cleanOllama(health.ollama);

    let status;
    if (!config.isEnabled) status = HEALTH_STATUS.DISABLED;
    else if (health.healthy) status = HEALTH_STATUS.OK;
    else status = HEALTH_STATUS.DEGRADED;

    return {
      status,
      enabled: config.isEnabled,
      reachable: health.reachable,
      healthy: health.healthy,
      serviceStatus: health.status,
      ollama
    };
  }

  async function check() {
    const [database, aiService] = await Promise.all([
      databaseCheck(),
      aiServiceCheck().catch((err) => {
        log.warn('health.ai_check_failed', { err });
        return {
          status: HEALTH_STATUS.DEGRADED,
          enabled: null,
          reachable: false,
          healthy: false,
          serviceStatus: null,
          ollama: null
        };
      })
    ]);
    const backend = backendCheck();

    let status = HEALTH_STATUS.OK;
    if (database.status === HEALTH_STATUS.DOWN) status = HEALTH_STATUS.DOWN;
    else if (aiService.status === HEALTH_STATUS.DEGRADED) status = HEALTH_STATUS.DEGRADED;

    return {
      status,
      checkedAt: now().toISOString(),
      checks: { backend, database, aiService }
    };
  }

  async function aiStatus({ probe = false, windowHours = 24 } = {}) {
    const since = new Date(now().getTime() - windowHours * HOUR_MS);
    const [config, service, usage, queued, running] = await Promise.all([
      getAiConfig(),
      aiServiceCheck({ probe }),
      summarizeAiInteractions({ interactionLogModel, since }),
      jobModel.countDocuments({ status: AI_JOB_STATUS.QUEUED }),
      jobModel.countDocuments({ status: AI_JOB_STATUS.RUNNING })
    ]);

    const recentErrors = usage.sample
      .filter((entry) => entry.outcome === INTERACTION_OUTCOME.FAILED)
      .slice(0, RECENT_ERROR_LIMIT)
      .map((entry) => ({
        id: String(entry.id ?? entry._id),
        at: entry.createdAt,
        taskType: entry.taskType,
        attempt: entry.attempt,
        code: entry.error?.code ?? null,
        reason: entry.error?.reason ?? null,
        message: entry.error?.message ?? null
      }));

    const { sample: _sample, ...performance } = usage;

    return {
      checkedAt: now().toISOString(),
      configuration: {
        isEnabled: config.isEnabled,
        modelName: config.modelName,
        ollamaBaseUrl: config.ollamaBaseUrl
      },
      service,
      queue: { queued, running },
      usage: { windowHours, ...performance },
      recentErrors
    };
  }

  return { check, aiStatus, aiServiceCheck };
}
