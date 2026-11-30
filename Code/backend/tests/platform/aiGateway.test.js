import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { createContextBuilder, CONTEXT_POLICIES } from '../../src/modules/aiGateway/contextBuilder.js';
import { createResultValidator, ResultValidationError } from '../../src/modules/aiGateway/resultValidator.js';
import { AiServiceError } from '../../src/integrations/aiServiceClient.js';
import {
  AI_TASK_ENDPOINTS,
  AI_TASK_TYPE,
  AI_TASK_TYPE_VALUES,
  MAX_CONTEXT_CHARS
} from '../../src/shared/constants/aiTasks.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';
import { AI_JOB_STATUS } from '../../src/shared/constants/statuses.js';
import { createFakeAiJobModel } from '../helpers/fakeAiJobModel.js';
import { createFakeAiInteractionLogModel } from '../helpers/fakeAiInteractionLogModel.js';
import { createFakeProjectModel } from '../helpers/fakeProjectModel.js';
import { createFakeTeamModel } from '../helpers/fakeTeamModel.js';

const silent = { info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };

const student = { id: 'user-1', role: ROLES.STUDENT };
const teammate = { id: 'user-2', role: ROLES.STUDENT };
const outsider = { id: 'user-9', role: ROLES.STUDENT };
const supervisor = { id: 'user-5', role: ROLES.SUPERVISOR };
const admin = { id: 'user-7', role: ROLES.SUB_ADMIN };

async function setup({ aiCall, maxAttempts = 2, concurrency = 1, validatorRules } = {}) {
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();

  const project = await projectModel.create({
    title: 'Campus Helper',
    description: 'An app',
    creatorId: student.id,
    supervisorId: supervisor.id,
    mode: 'team',
    stage: 'Idea Discovery'
  });
  teamModel.add({ projectId: project._id, leaderId: student.id, members: [teammate.id] });

  const calls = [];
  const aiClient = {
    async call(path, envelope) {
      calls.push({ path, envelope });
      return aiCall({ path, envelope, attempt: calls.length });
    }
  };

  const contextBuilder = createContextBuilder({ projectModel, teamModel });
  const resultValidator = createResultValidator({ rules: validatorRules });
  const service = createAiGatewayService({
    jobModel,
    interactionLogModel,
    contextBuilder,
    aiClient,
    resultValidator,
    maxAttempts,
    concurrency,
    retryDelayMs: 0,
    schedule: (callback) => setImmediate(callback),
    log: silent
  });

  return { service, jobModel, interactionLogModel, project, calls, contextBuilder, resultValidator };
}

function okResponse(envelope, overrides = {}) {
  return {
    requestId: envelope.requestId,
    taskType: envelope.taskType,
    promptVersion: envelope.promptVersion,
    result: { ideas: [{ title: 'Idea A' }] },
    model: 'llama3.2:3b',
    parameters: { temperature: 0.2, numCtx: 4096 },
    mlVersions: { m5: 'v1' },
    sourceIds: ['src-1'],
    validated: true,
    attempts: 1,
    timings: { totalMs: 120.5, modelMs: 100, loadMs: 0 },
    ...overrides
  };
}

const unavailable = () => new AiServiceError('unavailable', 'down', { retryable: true, status: 503 });

const start = (ctx, overrides = {}) =>
  ctx.service.createJob({
    taskType: AI_TASK_TYPE.IDEA_GENERATION,
    user: student,
    projectId: ctx.project.id,
    input: { profile: { domain: 'health' } },
    requestId: 'req-abcdef12',
    ...overrides
  });

test('a job is created queued, runs, and ends succeeded with its result', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });

  const created = await start(ctx);
  assert.equal(created.status, AI_JOB_STATUS.QUEUED);
  assert.equal(created.attempts, 0);
  assert.equal('context' in created, false);

  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.SUCCEEDED);
  assert.equal(job.attempts, 1);
  assert.deepEqual(job.result, { ideas: [{ title: 'Idea A' }] });
  assert.ok(job.startedAt && job.finishedAt);
  assert.equal(job.error, null);
});

test('the request sent to the AI service matches the envelope contract', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  await start(ctx);
  await ctx.service.whenIdle();

  const [{ path, envelope }] = ctx.calls;
  assert.equal(path, '/v1/ideas/generate');
  assert.deepEqual(Object.keys(envelope).sort(), [
    'context',
    'projectId',
    'promptVersion',
    'requestId',
    'requesterRole',
    'taskType'
  ]);
  assert.equal(envelope.requestId, 'req-abcdef12');
  assert.equal(envelope.projectId, ctx.project.id);
  assert.equal(envelope.requesterRole, 'student');
  assert.equal(envelope.promptVersion, 'v1');
  assert.deepEqual(envelope.context.profile, { domain: 'health' });
});

test('the request id falls back to the job id when none is given', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const created = await start(ctx, { requestId: null });
  await ctx.service.whenIdle();
  assert.equal(ctx.calls[0].envelope.requestId, created.id);
});

test('every AI call is written to the interaction log with its trace data', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  assert.equal(ctx.interactionLogModel.entries.length, 1);
  const entry = ctx.interactionLogModel.entries[0];
  assert.equal(String(entry.jobId), created.id);
  assert.equal(String(entry.projectId), ctx.project.id);
  assert.equal(String(entry.requestedBy), student.id);
  assert.equal(entry.taskType, 'idea_generation');
  assert.equal(entry.promptVersion, 'v1');
  assert.equal(entry.model, 'llama3.2:3b');
  assert.deepEqual(entry.parameters, { temperature: 0.2, numCtx: 4096 });
  assert.deepEqual(entry.sourceIds, ['src-1']);
  assert.deepEqual(entry.mlVersions, { m5: 'v1' });
  assert.deepEqual(entry.output, { ideas: [{ title: 'Idea A' }] });
  assert.equal(entry.validation.passed, true);
  assert.equal(entry.outcome, 'succeeded');
  assert.equal(entry.attempt, 1);
});

test('secrets in the input never reach the AI service or the stored job', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const token = `ghp_${'a1B2'.repeat(9)}`;
  await start(ctx, {
    input: { profile: { notes: `my token is ${token}`, password: 'hunter2hunter2' } }
  });
  await ctx.service.whenIdle();

  const sent = JSON.stringify(ctx.calls[0].envelope);
  assert.equal(sent.includes(token), false);
  assert.equal(sent.includes('hunter2hunter2'), false);
  assert.equal(JSON.stringify(ctx.jobModel.jobs[0].context).includes(token), false);
});

test('secrets in the AI result are removed before storing or logging', async () => {
  const token = `ghp_${'z9Y8'.repeat(9)}`;
  const ctx = await setup({
    aiCall: ({ envelope }) => okResponse(envelope, { result: { note: `use ${token}` } })
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(JSON.stringify(job.result).includes(token), false);
  assert.equal(JSON.stringify(ctx.interactionLogModel.entries[0].output).includes(token), false);
  assert.equal(ctx.interactionLogModel.entries[0].validation.redactions > 0, true);
});

test('a temporary failure is retried and then succeeds', async () => {
  const ctx = await setup({
    aiCall: ({ envelope, attempt }) => {
      if (attempt === 1) throw unavailable();
      return okResponse(envelope);
    }
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.SUCCEEDED);
  assert.equal(job.attempts, 2);
  assert.equal(ctx.calls.length, 2);
  assert.deepEqual(
    ctx.interactionLogModel.entries.map((entry) => [entry.attempt, entry.outcome]),
    [
      [1, 'failed'],
      [2, 'succeeded']
    ]
  );
});

test('a job fails with a safe message after the attempt limit', async () => {
  const ctx = await setup({
    aiCall: () => {
      throw unavailable();
    }
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(job.attempts, 2);
  assert.equal(job.result, null);
  assert.equal(job.error.code, ErrorCodes.AI_SERVICE_UNAVAILABLE);
  assert.equal(job.error.message, 'The AI service is not available right now');
  assert.equal(ctx.interactionLogModel.entries.length, 2);
});

test('a rejected request is not retried', async () => {
  const ctx = await setup({
    aiCall: () => {
      throw new AiServiceError('rejected', 'no', { retryable: false, status: 422 });
    }
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(job.attempts, 1);
  assert.equal(job.error.code, ErrorCodes.AI_JOB_FAILED);
  assert.equal(ctx.calls.length, 1);
});

test('output the AI service did not validate never becomes a result', async () => {
  const ctx = await setup({
    maxAttempts: 1,
    aiCall: ({ envelope }) => okResponse(envelope, { validated: false })
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(job.error.code, ErrorCodes.AI_RESULT_INVALID);
  assert.equal(job.result, null);
  const entry = ctx.interactionLogModel.entries[0];
  assert.equal(entry.validation.passed, false);
  assert.equal(entry.output, null);
  assert.equal(entry.validation.issues.length > 0, true);
});

test('a result that cites a source that was not retrieved is rejected', async () => {
  const ctx = await setup({
    maxAttempts: 1,
    aiCall: ({ envelope }) =>
      okResponse(envelope, {
        result: { findings: [{ text: 'x', sourceIds: ['src-1', 'invented-9'] }] },
        sourceIds: ['src-1']
      })
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(job.error.code, ErrorCodes.AI_RESULT_INVALID);
});

test('a response for a different request is rejected', async () => {
  const ctx = await setup({
    maxAttempts: 1,
    aiCall: ({ envelope }) => okResponse(envelope, { requestId: 'someone-else-1' })
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();
  assert.equal((await ctx.service.getJob(created.id, student)).status, AI_JOB_STATUS.FAILED);
});

test('task rules can add business checks to the result', async () => {
  const rules = {
    [AI_TASK_TYPE.IDEA_GENERATION]: [
      ({ result }) => (Array.isArray(result.ideas) && result.ideas.length >= 2 ? [] : ['Needs two ideas'])
    ]
  };
  const ctx = await setup({
    maxAttempts: 1,
    validatorRules: rules,
    aiCall: ({ envelope }) => okResponse(envelope)
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();
  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(ctx.interactionLogModel.entries[0].validation.issues[0].message, 'Needs two ideas');
});

test('a task handler stores the result with the project id and returns a reference', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const stored = [];
  ctx.service.registerTaskHandler(AI_TASK_TYPE.IDEA_GENERATION, {
    persist: async (payload) => {
      stored.push(payload);
      return { collection: 'ideas', id: 'abc123' };
    }
  });

  const created = await start(ctx);
  await ctx.service.whenIdle();

  assert.equal(stored.length, 1);
  assert.equal(stored[0].projectId, ctx.project.id);
  assert.equal(stored[0].requestedBy, student.id);
  assert.equal(stored[0].promptVersion, 'v1');
  assert.deepEqual(stored[0].sourceIds, ['src-1']);
  const job = await ctx.service.getJob(created.id, student);
  assert.deepEqual(job.resultRef, { collection: 'ideas', id: 'abc123' });
});

test('a failing task handler fails the job without a retry', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  ctx.service.registerTaskHandler(AI_TASK_TYPE.IDEA_GENERATION, {
    persist: async () => {
      throw new Error('database exploded with secret details');
    }
  });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  const job = await ctx.service.getJob(created.id, student);
  assert.equal(job.status, AI_JOB_STATUS.FAILED);
  assert.equal(job.attempts, 1);
  assert.equal(job.result, null);
  assert.equal(JSON.stringify(job).includes('exploded'), false);
});

test('only the configured number of jobs run at the same time', async () => {
  let running = 0;
  let peak = 0;
  const ctx = await setup({
    concurrency: 1,
    aiCall: async ({ envelope }) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 15));
      running -= 1;
      return okResponse(envelope);
    }
  });

  const first = await start(ctx, { requestId: 'req-job-0001' });
  const second = await start(ctx, { requestId: 'req-job-0002' });
  const third = await start(ctx, { requestId: 'req-job-0003' });

  assert.equal(second.queuePosition, 1);
  assert.equal(third.queuePosition, 2);
  assert.equal(first.queuePosition, null);

  await ctx.service.whenIdle();
  assert.equal(peak, 1);
  assert.equal(ctx.jobModel.jobs.every((job) => job.status === AI_JOB_STATUS.SUCCEEDED), true);
});

test('a job can only be claimed once', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const created = await start(ctx);
  await Promise.all([ctx.service.runJob(created.id), ctx.service.runJob(created.id)]);
  await ctx.service.whenIdle();
  assert.equal(ctx.calls.length, 1);
});

test('only the requester can read a job', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const created = await start(ctx);
  await ctx.service.whenIdle();

  for (const other of [teammate, outsider, supervisor, admin]) {
    await assert.rejects(ctx.service.getJob(created.id, other), (err) => err.code === ErrorCodes.NOT_FOUND);
  }
  await assert.rejects(ctx.service.getJob('not-an-id', student), (err) => err.code === ErrorCodes.NOT_FOUND);
  await assert.rejects(ctx.service.getJob('f'.repeat(24), student), (err) => err.code === ErrorCodes.NOT_FOUND);
});

test('createJob rejects unknown task types and bad prompt versions', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  await assert.rejects(start(ctx, { taskType: 'delete_everything' }), TypeError);
  await assert.rejects(start(ctx, { promptVersion: 'latest' }), TypeError);
  assert.equal(ctx.jobModel.jobs.length, 0);
});

test('createJob refuses users without access and creates no job', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });

  await assert.rejects(start(ctx, { user: outsider }), (err) => err.code === ErrorCodes.NOT_FOUND);
  await assert.rejects(start(ctx, { user: supervisor }), (err) => err.code === ErrorCodes.FORBIDDEN);
  await assert.rejects(start(ctx, { user: admin }), (err) => err.code === ErrorCodes.FORBIDDEN);
  await assert.rejects(start(ctx, { projectId: 'f'.repeat(24) }), (err) => err.code === ErrorCodes.NOT_FOUND);
  assert.equal(ctx.jobModel.jobs.length, 0);
  assert.equal(ctx.calls.length, 0);
});

test('a team member can start a job on the team project', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const created = await start(ctx, { user: teammate });
  await ctx.service.whenIdle();
  assert.equal((await ctx.service.getJob(created.id, teammate)).status, AI_JOB_STATUS.SUCCEEDED);
  assert.equal(ctx.calls[0].envelope.requesterRole, 'student');
});

test('interrupted jobs are put back in the queue after a restart', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const base = {
    type: 'idea_generation',
    projectId: ctx.project.id,
    requestedBy: student.id,
    requesterRole: 'student',
    promptVersion: 'v1',
    context: { profile: { domain: 'health' } },
    maxAttempts: 2
  };
  const queued = await ctx.jobModel.create({ ...base, status: 'queued', attempts: 0 });
  const interrupted = await ctx.jobModel.create({ ...base, status: 'running', attempts: 1 });
  const exhausted = await ctx.jobModel.create({ ...base, status: 'running', attempts: 2 });
  const done = await ctx.jobModel.create({ ...base, status: 'succeeded', attempts: 1 });

  const recovered = await ctx.service.recoverInterruptedJobs();
  await ctx.service.whenIdle();

  assert.equal(recovered, 2);
  const byId = async (id) => ctx.jobModel.findById(id);
  assert.equal((await byId(queued.id)).status, 'succeeded');
  assert.equal((await byId(interrupted.id)).status, 'succeeded');
  assert.equal((await byId(exhausted.id)).status, 'failed');
  assert.equal((await byId(done.id)).attempts, 1);
});

test('oversized and unknown input is handled by the context builder', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });

  await assert.rejects(
    ctx.contextBuilder.build({
      taskType: AI_TASK_TYPE.IDEA_GENERATION,
      user: student,
      projectId: ctx.project.id,
      input: { profile: { text: 'x'.repeat(MAX_CONTEXT_CHARS + 1) } }
    }),
    (err) => err.code === ErrorCodes.VALIDATION_ERROR
  );

  await assert.rejects(
    ctx.contextBuilder.build({
      taskType: AI_TASK_TYPE.IDEA_GENERATION,
      user: student,
      projectId: ctx.project.id,
      input: 'text'
    }),
    (err) => err.code === ErrorCodes.VALIDATION_ERROR
  );
});

test('the context holds only the fields the task needs and no account data', async () => {
  const ctx = await setup({ aiCall: ({ envelope }) => okResponse(envelope) });
  const built = await ctx.contextBuilder.build({
    taskType: AI_TASK_TYPE.IDEA_GENERATION,
    user: student,
    projectId: ctx.project.id,
    input: {
      profile: { domain: 'health', email: 'student@example.com', owner: { role: 'student', name: 'A' } },
      findings: [{ title: 'F', passwordHash: 'x' }],
      creatorId: 'user-1',
      supervisorId: 'user-5',
      unrelated: 'ignored'
    }
  });

  assert.deepEqual(built.droppedKeys.sort(), ['creatorId', 'supervisorId', 'unrelated']);
  assert.deepEqual(Object.keys(built.context).sort(), ['findings', 'profile', 'project']);
  assert.deepEqual(built.context.project, { mode: 'team' });
  assert.deepEqual(built.context.profile, { domain: 'health', owner: { name: 'A' } });
  assert.equal(JSON.stringify(built.context).includes('example.com'), false);
  assert.equal(JSON.stringify(built.context).includes('user-5'), false);
  assert.equal('passwordHash' in built.context.findings[0], false);
});

test('every task type has an endpoint and a context policy', () => {
  for (const type of AI_TASK_TYPE_VALUES) {
    assert.match(AI_TASK_ENDPOINTS[type], /^\/v1\/[a-z/]+$/, type);
    assert.ok(CONTEXT_POLICIES[type], type);
  }
});

test('the result validator reports each problem with a path', () => {
  const validator = createResultValidator();
  const envelope = { requestId: 'req-12345678', taskType: 'idea_generation', promptVersion: 'v1' };
  const response = okResponse(envelope, { result: { $where: 'x', nested: { 'a.b': 1 } }, validated: false });

  assert.throws(
    () => validator.validate({ envelope, response }),
    (err) => {
      assert.ok(err instanceof ResultValidationError);
      const paths = err.issues.map((item) => item.path);
      assert.ok(paths.includes('validated'));
      assert.ok(paths.includes('$where'));
      assert.ok(paths.includes('nested.a.b'));
      return true;
    }
  );
  assert.throws(
    () => validator.validate({ envelope, response: { requestId: 'req-12345678' } }),
    ResultValidationError
  );
});

const envelopeSource = fileURLToPath(new URL('../../../ai-service/app/core/envelope.py', import.meta.url));

test('task types match the AI service envelope', { skip: !existsSync(envelopeSource) }, () => {
  const source = readFileSync(envelopeSource, 'utf8');
  const block = source.match(/class TaskType\(str, Enum\):([\s\S]*?)\n\n\n/)[1];
  const pythonTypes = [...block.matchAll(/=\s*"([a-z_]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...pythonTypes].sort(), [...AI_TASK_TYPE_VALUES].sort());
});

test('request fields and id patterns match the AI service envelope', { skip: !existsSync(envelopeSource) }, () => {
  const source = readFileSync(envelopeSource, 'utf8');
  const fields = [...source.matchAll(/^    ([a-z_]+): [^\n]*$/gm)].map((match) => match[1]);
  for (const field of ['request_id', 'project_id', 'requester_role', 'task_type', 'prompt_version', 'context']) {
    assert.ok(fields.includes(field), field);
  }
  assert.match(source, /REQUEST_ID_PATTERN = r"\^\[A-Za-z0-9\._-\]\{8,64\}\$"/);
  assert.match(source, /MAX_CONTEXT_CHARS = 60_000/);
  assert.equal(MAX_CONTEXT_CHARS, 60000);
});
