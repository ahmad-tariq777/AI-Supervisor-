import { env } from '../../config/env.js';
import { aiServiceClient } from '../../integrations/aiServiceClient.js';
import { AppError } from '../../shared/errors/AppError.js';
import { ErrorCodes } from '../../shared/errors/errorCodes.js';
import {
  AI_TASK_ENDPOINTS,
  AI_TASK_TYPE_VALUES,
  DEFAULT_PROMPT_VERSION,
  PROMPT_VERSION_PATTERN,
  REQUEST_ID_PATTERN
} from '../../shared/constants/aiTasks.js';
import { AI_JOB_ACTIVE_STATUS_VALUES, AI_JOB_STATUS } from '../../shared/constants/statuses.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { adminService } from '../admin/admin.service.js';
import { AiInteractionLog, INTERACTION_OUTCOME } from './aiInteractionLog.model.js';
import { AiJob } from './aiJob.model.js';
import { contextBuilder as defaultContextBuilder } from './contextBuilder.js';
import { ResultValidationError, resultValidator as defaultResultValidator } from './resultValidator.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const NOT_FOUND_MESSAGE = 'AI job not found';
const MAX_LOGGED_ISSUES = 20;

const SAFE_MESSAGES = Object.freeze({
  [ErrorCodes.AI_SERVICE_UNAVAILABLE]: 'The AI service is not available right now',
  [ErrorCodes.AI_RESULT_INVALID]: 'The AI result did not pass the quality checks',
  [ErrorCodes.AI_JOB_FAILED]: 'The AI could not complete this request'
});

const INTERRUPTED_MESSAGE = 'The job was interrupted by a server restart';

const idOf = (doc) => String(doc.id ?? doc._id);
const isoOrNull = (value) => (value ? new Date(value).toISOString() : null);

export function publicJob(job, { queuePosition = null } = {}) {
  const failed = job.status === AI_JOB_STATUS.FAILED;
  const succeeded = job.status === AI_JOB_STATUS.SUCCEEDED;
  return {
    id: idOf(job),
    type: job.type,
    projectId: String(job.projectId),
    status: job.status,
    attempts: job.attempts ?? 0,
    maxAttempts: job.maxAttempts ?? 1,
    retrying: job.status === AI_JOB_STATUS.QUEUED && (job.attempts ?? 0) > 0,
    queuePosition,
    error: failed && job.error ? { code: job.error.code, message: job.error.message } : null,
    result: succeeded ? (job.result ?? null) : null,
    resultRef: succeeded && job.resultRef
      ? { collection: job.resultRef.collectionName, id: job.resultRef.id }
      : null,
    queuedAt: isoOrNull(job.queuedAt ?? job.createdAt),
    startedAt: isoOrNull(job.startedAt),
    finishedAt: isoOrNull(job.finishedAt)
  };
}

function describeFailure(err, stage) {
  if (err instanceof ResultValidationError) {
    return {
      code: ErrorCodes.AI_RESULT_INVALID,
      reason: 'invalid_result',
      retryable: true,
      issues: err.issues
    };
  }
  if (err?.name === 'AiServiceError') {
    return { code: err.code, reason: err.reason, retryable: err.retryable, issues: [] };
  }
  return {
    code: ErrorCodes.AI_JOB_FAILED,
    reason: stage === 'record' ? 'log_write_failed' : stage === 'persist' ? 'persist_failed' : 'internal',
    retryable: stage === 'record',
    issues: []
  };
}

function normalizeResultRef(ref) {
  if (ref === undefined || ref === null) return null;
  if (typeof ref?.collection !== 'string' || ref.id === undefined || ref.id === null) {
    throw new TypeError('A task handler must return { collection, id } or nothing');
  }
  return { collectionName: ref.collection.slice(0, 60), id: String(ref.id).slice(0, 60) };
}

export function createAiGatewayService({
  jobModel,
  interactionLogModel,
  contextBuilder,
  aiClient,
  resultValidator,
  isAiEnabled = async () => true,
  maxAttempts = 2,
  concurrency = 1,
  retryDelayMs = 3000,
  schedule = (callback, ms) => {
    const timer = setTimeout(callback, ms);
    timer.unref?.();
    return timer;
  },
  now = () => new Date(),
  log = defaultLogger
}) {
  const handlers = new Map();
  const pending = [];
  let active = 0;
  let scheduled = 0;
  let idleWaiters = [];

  function notifyIdle() {
    if (active > 0 || scheduled > 0 || pending.length > 0) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  }

  function pump() {
    while (active < concurrency && pending.length > 0) {
      const jobId = pending.shift();
      active += 1;
      runJob(jobId)
        .catch((err) => log.error('ai_job.run_crashed', { err, jobId }))
        .finally(() => {
          active -= 1;
          pump();
        });
    }
    notifyIdle();
  }

  function enqueue(jobId) {
    const id = String(jobId);
    if (pending.includes(id)) return;
    pending.push(id);
    pump();
  }

  function enqueueLater(jobId, delayMs) {
    scheduled += 1;
    schedule(() => {
      scheduled -= 1;
      enqueue(jobId);
    }, delayMs);
  }

  function whenIdle() {
    return new Promise((resolve) => {
      idleWaiters.push(resolve);
      notifyIdle();
    });
  }

  function registerTaskHandler(taskType, handler) {
    if (!AI_TASK_TYPE_VALUES.includes(taskType)) {
      throw new TypeError(`Unknown AI task type ${taskType}`);
    }
    if (typeof handler?.persist !== 'function') {
      throw new TypeError('A task handler needs a persist function');
    }
    handlers.set(taskType, handler);
  }

  function queuePositionOf(job) {
    if (job.status !== AI_JOB_STATUS.QUEUED) return null;
    const index = pending.indexOf(idOf(job));
    return index === -1 ? null : index + 1;
  }

  async function createJob({
    taskType,
    user,
    projectId,
    input = {},
    promptVersion = DEFAULT_PROMPT_VERSION,
    requestId = null
  }) {
    if (!AI_TASK_TYPE_VALUES.includes(taskType)) {
      throw new TypeError(`Unknown AI task type ${taskType}`);
    }
    if (!PROMPT_VERSION_PATTERN.test(promptVersion)) {
      throw new TypeError('Prompt version must look like v1');
    }

    if (!(await isAiEnabled())) {
      throw new AppError(
        ErrorCodes.AI_SERVICE_UNAVAILABLE,
        'AI features are turned off by an administrator'
      );
    }

    const built = await contextBuilder.build({ taskType, user, projectId, input });

    const job = await jobModel.create({
      type: taskType,
      projectId: built.project.id ?? built.project._id,
      requestedBy: user.id,
      requesterRole: user.role,
      status: AI_JOB_STATUS.QUEUED,
      attempts: 0,
      maxAttempts,
      requestId: requestId && REQUEST_ID_PATTERN.test(requestId) ? requestId : null,
      promptVersion,
      context: built.context,
      queuedAt: now()
    });

    log.info('ai_job.queued', {
      jobId: idOf(job),
      projectId: String(job.projectId),
      taskType,
      droppedKeys: built.droppedKeys,
      redactions: built.redactions
    });

    enqueue(idOf(job));
    return publicJob(job, { queuePosition: queuePositionOf(job) });
  }

  async function getJob(jobId, user) {
    if (!OBJECT_ID.test(String(jobId))) throw AppError.notFound(NOT_FOUND_MESSAGE);
    const job = await jobModel.findById(jobId);
    if (!job || String(job.requestedBy) !== String(user?.id)) {
      throw AppError.notFound(NOT_FOUND_MESSAGE);
    }
    return publicJob(job, { queuePosition: queuePositionOf(job) });
  }

  function buildEnvelope(job) {
    return {
      requestId: job.requestId ?? idOf(job),
      projectId: String(job.projectId),
      requesterRole: job.requesterRole,
      taskType: job.type,
      promptVersion: job.promptVersion,
      context: job.context ?? {}
    };
  }

  function interactionBase(job, envelope, durationMs) {
    return {
      jobId: job.id ?? job._id,
      projectId: job.projectId,
      requestedBy: job.requestedBy,
      taskType: job.type,
      promptVersion: job.promptVersion,
      requestId: envelope.requestId,
      attempt: job.attempts,
      durationMs: Math.round(durationMs * 100) / 100
    };
  }

  async function recordSuccess(job, envelope, accepted, durationMs) {
    await interactionLogModel.create({
      ...interactionBase(job, envelope, durationMs),
      outcome: INTERACTION_OUTCOME.SUCCEEDED,
      model: accepted.model,
      parameters: accepted.parameters,
      sourceIds: accepted.sourceIds,
      mlVersions: accepted.mlVersions,
      output: accepted.result,
      validation: { passed: true, aiServiceValidated: true, redactions: accepted.redactions, issues: [] },
      timings: accepted.timings
    });
  }

  async function recordFailure(job, envelope, failure, response, durationMs) {
    try {
      await interactionLogModel.create({
        ...interactionBase(job, envelope, durationMs),
        outcome: INTERACTION_OUTCOME.FAILED,
        model: typeof response?.model === 'string' ? response.model : null,
        parameters: response?.parameters ?? null,
        sourceIds: Array.isArray(response?.sourceIds) ? response.sourceIds.filter((id) => typeof id === 'string') : [],
        mlVersions: response?.mlVersions && typeof response.mlVersions === 'object' ? response.mlVersions : {},
        output: null,
        validation: {
          passed: false,
          aiServiceValidated: typeof response?.validated === 'boolean' ? response.validated : null,
          redactions: 0,
          issues: failure.issues.slice(0, MAX_LOGGED_ISSUES)
        },
        error: {
          code: failure.code,
          reason: failure.reason,
          message: SAFE_MESSAGES[failure.code] ?? SAFE_MESSAGES[ErrorCodes.AI_JOB_FAILED]
        }
      });
    } catch (err) {
      log.error('ai_job.log_write_failed', { err, jobId: idOf(job) });
    }
  }

  async function finishFailed(job, code, message) {
    return jobModel.findOneAndUpdate(
      { _id: idOf(job), status: AI_JOB_STATUS.RUNNING },
      {
        $set: {
          status: AI_JOB_STATUS.FAILED,
          error: { code, message },
          finishedAt: now(),
          nextAttemptAt: null
        }
      },
      { new: true, runValidators: true }
    );
  }

  async function handleFailure(job, envelope, err, { stage, response, durationMs }) {
    const failure = describeFailure(err, stage);
    const message = SAFE_MESSAGES[failure.code] ?? SAFE_MESSAGES[ErrorCodes.AI_JOB_FAILED];
    const jobLog = log.child ? log.child({ jobId: idOf(job) }) : log;

    jobLog.warn('ai_job.attempt_failed', {
      attempt: job.attempts,
      stage,
      code: failure.code,
      reason: failure.reason,
      retryable: failure.retryable
    });
    if (stage === 'persist' || stage === 'record') {
      jobLog.error('ai_job.internal_failure', { err, stage });
    }

    if (stage === 'call' || stage === 'validate') {
      await recordFailure(job, envelope, failure, response, durationMs);
    }

    if (failure.retryable && job.attempts < job.maxAttempts) {
      const retryAt = new Date(now().getTime() + retryDelayMs);
      const requeued = await jobModel.findOneAndUpdate(
        { _id: idOf(job), status: AI_JOB_STATUS.RUNNING },
        {
          $set: {
            status: AI_JOB_STATUS.QUEUED,
            error: { code: failure.code, message },
            nextAttemptAt: retryAt
          }
        },
        { new: true, runValidators: true }
      );
      if (requeued) enqueueLater(idOf(job), retryDelayMs);
      return;
    }

    await finishFailed(job, failure.code, message);
    jobLog.info('ai_job.failed', { attempts: job.attempts, code: failure.code });
  }

  async function runJob(jobId) {
    const job = await jobModel.findOneAndUpdate(
      { _id: String(jobId), status: AI_JOB_STATUS.QUEUED },
      { $set: { status: AI_JOB_STATUS.RUNNING, startedAt: now(), nextAttemptAt: null }, $inc: { attempts: 1 } },
      { new: true, runValidators: true }
    );
    if (!job) return null;

    const envelope = buildEnvelope(job);
    const startedAt = performance.now();
    let stage = 'call';
    let response;

    try {
      response = await aiClient.call(AI_TASK_ENDPOINTS[job.type], envelope);

      stage = 'validate';
      const accepted = resultValidator.validate({ envelope, response });
      const durationMs = performance.now() - startedAt;

      stage = 'record';
      await recordSuccess(job, envelope, accepted, durationMs);

      stage = 'persist';
      const handler = handlers.get(job.type);
      const ref = handler
        ? await handler.persist({
            jobId: idOf(job),
            projectId: String(job.projectId),
            requestedBy: String(job.requestedBy),
            requesterRole: job.requesterRole,
            taskType: job.type,
            promptVersion: job.promptVersion,
            result: accepted.result,
            sourceIds: accepted.sourceIds,
            mlVersions: accepted.mlVersions,
            model: accepted.model
          })
        : null;
      const resultRef = normalizeResultRef(ref);

      const finished = await jobModel.findOneAndUpdate(
        { _id: idOf(job), status: AI_JOB_STATUS.RUNNING },
        {
          $set: {
            status: AI_JOB_STATUS.SUCCEEDED,
            result: accepted.result,
            resultRef,
            error: null,
            finishedAt: now(),
            nextAttemptAt: null
          }
        },
        { new: true, runValidators: true }
      );
      if (finished) {
        log.info('ai_job.succeeded', {
          jobId: idOf(job),
          taskType: job.type,
          attempts: job.attempts,
          durationMs: Math.round(durationMs)
        });
      }
      return finished;
    } catch (err) {
      await handleFailure(job, envelope, err, {
        stage,
        response,
        durationMs: performance.now() - startedAt
      });
      return null;
    }
  }

  async function recoverInterruptedJobs() {
    const jobs = await jobModel.find({ status: { $in: AI_JOB_ACTIVE_STATUS_VALUES } }).sort({ createdAt: 1 });
    let recovered = 0;

    for (const job of jobs) {
      if (job.status === AI_JOB_STATUS.RUNNING) {
        if (job.attempts >= job.maxAttempts) {
          await finishFailed(job, ErrorCodes.AI_JOB_FAILED, INTERRUPTED_MESSAGE);
          continue;
        }
        await jobModel.findOneAndUpdate(
          { _id: idOf(job), status: AI_JOB_STATUS.RUNNING },
          { $set: { status: AI_JOB_STATUS.QUEUED } },
          { new: true, runValidators: true }
        );
      }
      enqueue(idOf(job));
      recovered += 1;
    }

    if (recovered > 0) log.info('ai_job.recovered', { count: recovered });
    return recovered;
  }

  return {
    createJob,
    getJob,
    runJob,
    registerTaskHandler,
    recoverInterruptedJobs,
    whenIdle
  };
}

export const aiGatewayService = createAiGatewayService({
  jobModel: AiJob,
  interactionLogModel: AiInteractionLog,
  contextBuilder: defaultContextBuilder,
  aiClient: aiServiceClient,
  resultValidator: defaultResultValidator,
  isAiEnabled: () => adminService.isAiEnabled(),
  maxAttempts: env.AI_JOB_MAX_ATTEMPTS,
  concurrency: env.AI_JOB_MAX_CONCURRENT,
  retryDelayMs: env.AI_JOB_RETRY_DELAY_MS
});
