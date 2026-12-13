import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { createContextBuilder } from '../../src/modules/aiGateway/contextBuilder.js';
import { createResultValidator } from '../../src/modules/aiGateway/resultValidator.js';
import {
  buildDiscoveryInput,
  createDiscoveryService,
  publicDiscovery
} from '../../src/modules/discovery/discovery.service.js';
import { DiscoveryProfile } from '../../src/modules/discovery/discoveryProfile.model.js';
import { discoveryMessageSchema, startPathSchema } from '../../src/modules/discovery/discovery.validators.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';
import { AI_JOB_STATUS } from '../../src/shared/constants/statuses.js';
import { DISCOVERY_LIMITS, DISCOVERY_PATH, FIELD_QUESTIONS, WRAP_UP_MESSAGE } from '../../src/shared/constants/discovery.js';
import { createFakeAiJobModel } from '../helpers/fakeAiJobModel.js';
import { createFakeAiInteractionLogModel } from '../helpers/fakeAiInteractionLogModel.js';
import { createFakeDiscoveryProfileModel } from '../helpers/fakeDiscoveryProfileModel.js';
import { createFakeProjectModel } from '../helpers/fakeProjectModel.js';
import { createFakeTeamModel } from '../helpers/fakeTeamModel.js';

const silent = { info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };
const student = { id: 'user-1', role: ROLES.STUDENT };

const emptyUpdate = { domain: '', interests: [], skills: [], targetUsers: [], region: '', budget: '', resources: [], constraints: [] };

const aiReply = (overrides = {}) => ({
  message: 'Health sounds great. What technical skills do you have?',
  askedField: 'skills',
  profile: { ...emptyUpdate, domain: 'Health' },
  skippedFields: [],
  ...overrides
});

const envelopeResponse = (envelope, result) => ({
  requestId: envelope.requestId,
  taskType: envelope.taskType,
  promptVersion: envelope.promptVersion,
  result,
  model: 'llama3.2:3b',
  parameters: { temperature: 0.6, numCtx: 4096 },
  mlVersions: {},
  sourceIds: [],
  validated: true,
  attempts: 1,
  timings: { totalMs: 10, modelMs: 8, loadMs: 0 }
});

async function setup({ replies = [aiReply()], aiEnabled = true, projectOverrides = {} } = {}) {
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();
  const profileModel = createFakeDiscoveryProfileModel();

  const project = await projectModel.create({
    title: 'Campus Helper',
    creatorId: student.id,
    mode: 'individual',
    stage: 'Idea Discovery',
    ...projectOverrides
  });

  const calls = [];
  const queue = [...replies];
  const state = { enabled: aiEnabled, hold: null };
  const aiClient = {
    async call(path, envelope) {
      calls.push({ path, envelope });
      if (state.hold) await state.hold;
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return envelopeResponse(envelope, typeof next === 'function' ? next(envelope) : next);
    }
  };

  const gateway = createAiGatewayService({
    jobModel,
    interactionLogModel,
    contextBuilder: createContextBuilder({ projectModel, teamModel }),
    aiClient,
    resultValidator: createResultValidator(),
    isAiEnabled: async () => state.enabled,
    maxAttempts: 1,
    retryDelayMs: 0,
    log: silent
  });

  let turn = 0;
  const service = createDiscoveryService({
    profileModel,
    jobModel,
    gateway,
    log: silent,
    newTurnId: () => `turn-${String(++turn).padStart(8, '0')}`
  });
  service.registerAiHandlers();

  return { service, gateway, profileModel, jobModel, project, calls, queue, state };
}

const startAi = (ctx) => ctx.service.startPath(ctx.project, DISCOVERY_PATH.AI_DISCOVERY);
const say = (ctx, content = 'I like health apps') => ctx.service.sendMessage(student, ctx.project, content);

test('choosing AI discovery creates the profile and the AI opens the conversation', async () => {
  const ctx = await setup();
  const { discovery, created } = await startAi(ctx);

  assert.equal(created, true);
  assert.equal(discovery.path, DISCOVERY_PATH.AI_DISCOVERY);
  assert.equal(discovery.projectId, ctx.project.id);
  assert.equal(discovery.messages.length, 1);
  assert.equal(discovery.messages[0].role, 'assistant');
  assert.equal(discovery.messages[0].field, 'domain');
  assert.ok(discovery.messages[0].content.includes(FIELD_QUESTIONS.domain));
  assert.deepEqual(discovery.missingFields.slice(0, 4), ['domain', 'skills', 'targetUsers', 'budget']);
  assert.equal(discovery.readyForResearch, false);
  assert.equal(discovery.activeJobId, null);
  assert.equal(ctx.calls.length, 0);
});

test('choosing an existing idea creates a profile with no conversation', async () => {
  const ctx = await setup();
  const { discovery, created } = await ctx.service.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  assert.equal(created, true);
  assert.equal(discovery.path, DISCOVERY_PATH.EXISTING_IDEA);
  assert.deepEqual(discovery.messages, []);
});

test('choosing the same path again changes nothing', async () => {
  const ctx = await setup();
  await startAi(ctx);
  const again = await startAi(ctx);
  assert.equal(again.created, false);
  assert.equal(again.discovery.messages.length, 1);
  assert.equal(ctx.profileModel.docs.length, 1);
});

test('the path can be switched before an idea is selected, and the opening is added when needed', async () => {
  const ctx = await setup();
  await ctx.service.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  const toAi = await startAi(ctx);
  assert.equal(toAi.discovery.path, DISCOVERY_PATH.AI_DISCOVERY);
  assert.equal(toAi.discovery.messages.length, 1);

  const toIdea = await ctx.service.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  assert.equal(toIdea.discovery.path, DISCOVERY_PATH.EXISTING_IDEA);
  assert.equal(toIdea.discovery.messages.length, 1);
});

test('the path cannot change once an idea is selected', async () => {
  const ctx = await setup({ projectOverrides: { selectedIdeaId: 'a'.repeat(24) } });
  await ctx.service.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  await assert.rejects(startAi(ctx), (err) => err.code === ErrorCodes.CONFLICT);
});

test('discovery is only available in the Idea Discovery stage', async () => {
  const ctx = await setup({ projectOverrides: { stage: 'Execution' } });
  await assert.rejects(startAi(ctx), (err) => err.code === ErrorCodes.CONFLICT);
});

test('reading discovery before it was started is a not found error', async () => {
  const ctx = await setup();
  await assert.rejects(ctx.service.getDiscovery(ctx.project), (err) => err.code === ErrorCodes.NOT_FOUND);
});

test('an answer starts a job, and the result updates the profile and adds the next question', async () => {
  const ctx = await setup();
  await startAi(ctx);

  const sent = await say(ctx);
  assert.equal(sent.job.status, AI_JOB_STATUS.QUEUED);
  assert.equal(sent.discovery.messages.length, 2);
  assert.equal(sent.discovery.messages[1].role, 'student');
  assert.equal(sent.discovery.activeJobId, sent.job.id);

  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.profile.domain, 'Health');
  assert.equal(discovery.messages.length, 3);
  assert.deepEqual(
    discovery.messages.map((message) => message.role),
    ['assistant', 'student', 'assistant']
  );
  assert.equal(discovery.messages[2].field, 'skills');
  assert.equal(discovery.messages[2].content, aiReply().message);
  assert.equal(discovery.activeJobId, null);
  assert.equal(discovery.missingFields.includes('domain'), false);

  const job = await ctx.jobModel.findById(sent.job.id);
  assert.equal(job.status, AI_JOB_STATUS.SUCCEEDED);
  assert.deepEqual(job.resultRef, { collectionName: 'discoveryProfiles', id: discovery.id });
});

test('the AI receives the conversation, the missing fields and the profile, and nothing else', async () => {
  const ctx = await setup();
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();

  const [{ path, envelope }] = ctx.calls;
  assert.equal(path, '/v1/discovery/chat');
  assert.equal(envelope.taskType, 'discovery_chat');
  assert.equal(envelope.requestId, 'turn-00000001');
  assert.deepEqual(Object.keys(envelope.context).sort(), ['conversation', 'missingFields', 'profile', 'project']);
  assert.deepEqual(envelope.context.project, { mode: 'individual' });
  assert.deepEqual(envelope.context.conversation.map((turn) => turn.speaker), ['assistant', 'student']);
  assert.equal(envelope.context.conversation[0].field, 'domain');
  assert.equal(envelope.context.conversation[1].content, 'I like health apps');
  assert.deepEqual(envelope.context.missingFields.slice(0, 4), ['domain', 'skills', 'targetUsers', 'budget']);
  assert.equal(envelope.context.profile.domain, '');
  assert.deepEqual(envelope.context.profile.skippedFields, []);
});

test('tokens and passwords in an answer are removed before they are stored or sent', async () => {
  const ctx = await setup();
  await startAi(ctx);
  const sent = await say(ctx, 'my password: hunter2hunter2 and I like health');
  await ctx.gateway.whenIdle();

  const stored = sent.discovery.messages[1].content;
  assert.equal(stored.includes('hunter2hunter2'), false);
  assert.equal(JSON.stringify(ctx.calls[0].envelope).includes('hunter2hunter2'), false);
  assert.ok(stored.includes('I like health'));
});

test('a question about a field that is already filled is replaced by the rule-based question', async () => {
  const ctx = await setup({
    replies: [aiReply({ askedField: 'domain', message: 'Which domain do you like?' })]
  });
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  const last = discovery.messages.at(-1);
  assert.equal(last.field, 'skills');
  assert.equal(last.content, FIELD_QUESTIONS.skills);
});

test('an empty or junk AI message falls back to the rule-based question and junk values are ignored', async () => {
  const ctx = await setup({
    replies: [aiReply({ message: '   ', profile: { ...emptyUpdate, domain: 'unknown', skills: ['n/a'] } })]
  });
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.profile.domain, '');
  assert.equal(discovery.messages.at(-1).field, 'domain');
  assert.equal(discovery.messages.at(-1).content, FIELD_QUESTIONS.domain);
});

test('the conversation finishes with a wrap-up once every field is filled or skipped', async () => {
  const ctx = await setup({
    replies: [
      aiReply({
        askedField: 'none',
        message: 'Thanks! Please review your profile.',
        profile: {
          ...emptyUpdate,
          domain: 'Health',
          skills: ['Python'],
          targetUsers: ['Nurses'],
          budget: 'none',
          interests: ['AI']
        },
        skippedFields: ['region', 'resources', 'constraints']
      })
    ]
  });
  await startAi(ctx);
  await say(ctx, 'health, python, nurses, no budget, I like AI, skip the rest');
  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.complete, true);
  assert.equal(discovery.readyForResearch, true);
  assert.deepEqual(discovery.missingFields, []);
  assert.deepEqual(discovery.skippedFields, ['region', 'resources', 'constraints']);
  assert.equal(discovery.messages.at(-1).field, null);
  assert.equal(discovery.messages.at(-1).content, 'Thanks! Please review your profile.');
});

test('a wrap-up while required fields are still missing is replaced by the next question', async () => {
  const ctx = await setup({ replies: [aiReply({ askedField: 'none', message: 'All done!' })] });
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.complete, false);
  assert.equal(discovery.messages.at(-1).content, FIELD_QUESTIONS.skills);
});

test('a wrap-up from the AI is replaced by the standard one when it is empty', async () => {
  const ctx = await setup({
    replies: [
      aiReply({
        askedField: 'none',
        message: '',
        profile: { ...emptyUpdate, domain: 'Health', skills: ['Go'], targetUsers: ['Vets'], budget: '0' },
        skippedFields: ['interests', 'region', 'resources', 'constraints']
      })
    ]
  });
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();
  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.messages.at(-1).content, WRAP_UP_MESSAGE);
});

test('profile values from earlier turns survive a later reply that leaves them empty', async () => {
  const ctx = await setup({
    replies: [
      aiReply(),
      aiReply({
        askedField: 'targetUsers',
        message: 'Who will use it?',
        profile: { ...emptyUpdate, skills: ['Python', 'React'] }
      })
    ]
  });
  await startAi(ctx);
  await say(ctx);
  await ctx.gateway.whenIdle();
  await say(ctx, 'Python and React');
  await ctx.gateway.whenIdle();

  const discovery = await ctx.service.getDiscovery(ctx.project);
  assert.equal(discovery.profile.domain, 'Health');
  assert.deepEqual(discovery.profile.skills, ['Python', 'React']);
  assert.equal(discovery.messages.length, 5);
  assert.deepEqual(ctx.calls[1].envelope.context.profile.domain, 'Health');
});

test('a second answer is refused while the AI is still answering the first', async () => {
  const ctx = await setup();
  let release;
  ctx.state.hold = new Promise((resolve) => {
    release = resolve;
  });
  await startAi(ctx);
  await say(ctx);
  await assert.rejects(say(ctx, 'another one'), (err) => err.code === ErrorCodes.CONFLICT);

  const mid = await ctx.service.getDiscovery(ctx.project);
  assert.equal(mid.messages.length, 2);

  release();
  await ctx.gateway.whenIdle();
  const done = await ctx.service.getDiscovery(ctx.project);
  assert.equal(done.messages.length, 3);
});

test('a failed AI call keeps the answer and lets the student send another message', async () => {
  const ctx = await setup({
    replies: [new Error('boom'), aiReply()]
  });
  await startAi(ctx);
  const first = await say(ctx);
  await ctx.gateway.whenIdle();

  const failedJob = await ctx.jobModel.findById(first.job.id);
  assert.equal(failedJob.status, AI_JOB_STATUS.FAILED);

  const afterFailure = await ctx.service.getDiscovery(ctx.project);
  assert.equal(afterFailure.messages.length, 2);

  await say(ctx, 'I like health apps');
  await ctx.gateway.whenIdle();
  const recovered = await ctx.service.getDiscovery(ctx.project);
  assert.equal(recovered.profile.domain, 'Health');
  assert.equal(recovered.messages.length, 4);
});

test('when AI is turned off the answer is not saved and the error says so', async () => {
  const ctx = await setup({ aiEnabled: false });
  await startAi(ctx);
  await assert.rejects(say(ctx), (err) => err.code === ErrorCodes.AI_SERVICE_UNAVAILABLE);

  const doc = ctx.profileModel.docs[0];
  assert.equal(doc.messages.length, 1);
  assert.equal(doc.activeTurnId, null);
  assert.equal(ctx.jobModel.jobs.length, 0);

  ctx.state.enabled = true;
  await say(ctx);
  await ctx.gateway.whenIdle();
  assert.equal((await ctx.service.getDiscovery(ctx.project)).messages.length, 3);
});

test('answers are refused when AI discovery was not chosen or not started', async () => {
  const ctx = await setup();
  await assert.rejects(say(ctx), (err) => err.code === ErrorCodes.NOT_FOUND);
  await ctx.service.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  await assert.rejects(say(ctx), (err) => err.code === ErrorCodes.CONFLICT);
  assert.equal(ctx.jobModel.jobs.length, 0);
});

test('answers are refused outside the Idea Discovery stage', async () => {
  const ctx = await setup();
  await startAi(ctx);
  ctx.project.stage = 'Execution';
  await assert.rejects(say(ctx), (err) => err.code === ErrorCodes.CONFLICT);
});

test('a full conversation accepts no more answers', async () => {
  const ctx = await setup();
  await startAi(ctx);
  const doc = ctx.profileModel.docs[0];
  doc.messages = Array.from({ length: DISCOVERY_LIMITS.maxMessages - 1 }, (_, index) => ({
    role: index % 2 === 0 ? 'assistant' : 'student',
    content: `m${index}`,
    field: null
  }));
  await assert.rejects(say(ctx), (err) => err.code === ErrorCodes.CONFLICT);
});

test('a result that belongs to an older turn is ignored', async () => {
  const ctx = await setup();
  await startAi(ctx);
  const sent = await say(ctx);
  await ctx.gateway.whenIdle();
  const before = structuredClone(ctx.profileModel.docs[0]);

  const outcome = await ctx.service.applyChatResult({
    jobId: sent.job.id,
    projectId: ctx.project.id,
    result: aiReply({ profile: { ...emptyUpdate, domain: 'Finance' } })
  });
  assert.equal(outcome, null);
  assert.deepEqual(ctx.profileModel.docs[0].domain, before.domain);
  assert.equal(ctx.profileModel.docs[0].messages.length, before.messages.length);
});

test('a result for a job from a different turn is ignored while a turn is open', async () => {
  const ctx = await setup();
  let release;
  ctx.state.hold = new Promise((resolve) => {
    release = resolve;
  });
  await startAi(ctx);
  await say(ctx);

  const strayJob = await ctx.jobModel.create({
    type: 'discovery_chat',
    projectId: ctx.project.id,
    requestedBy: student.id,
    requesterRole: 'student',
    status: 'running',
    promptVersion: 'v1',
    requestId: 'another-turn-id'
  });
  const outcome = await ctx.service.applyChatResult({
    jobId: strayJob.id,
    projectId: ctx.project.id,
    result: aiReply({ profile: { ...emptyUpdate, domain: 'Finance' } })
  });
  assert.equal(outcome, null);
  assert.equal(ctx.profileModel.docs[0].domain, '');

  release();
  await ctx.gateway.whenIdle();
  assert.equal(ctx.profileModel.docs[0].domain, 'Health');
});

test('only the last messages are sent to the AI', async () => {
  const ctx = await setup();
  await startAi(ctx);
  const doc = ctx.profileModel.docs[0];
  doc.messages = Array.from({ length: 30 }, (_, index) => ({
    role: index % 2 === 0 ? 'assistant' : 'student',
    content: `message ${index}`,
    field: null
  }));
  const input = buildDiscoveryInput(doc, { role: 'student', content: 'latest', field: null });
  assert.equal(input.conversation.length, DISCOVERY_LIMITS.contextMessages);
  assert.equal(input.conversation.at(-1).content, 'latest');
  assert.equal(input.conversation.every((turn) => 'speaker' in turn && !('role' in turn)), true);
});

test('the public view hides internal fields', async () => {
  const ctx = await setup();
  const { discovery } = await startAi(ctx);
  assert.equal('activeTurnId' in discovery, false);
  assert.deepEqual(
    Object.keys(discovery).sort(),
    [
      'activeJobId',
      'complete',
      'confirmedAt',
      'createdAt',
      'id',
      'messages',
      'missingFields',
      'missingRequired',
      'path',
      'profile',
      'projectId',
      'readyForResearch',
      'skippedFields',
      'updatedAt'
    ]
  );
  assert.equal(publicDiscovery(ctx.profileModel.docs[0]).projectId, ctx.project.id);
});

test('the start schema accepts only the two known paths', () => {
  assert.equal(startPathSchema.safeParse({ path: 'ai_discovery' }).success, true);
  assert.equal(startPathSchema.safeParse({ path: 'existing_idea' }).success, true);
  assert.equal(startPathSchema.safeParse({ path: 'other' }).success, false);
  assert.equal(startPathSchema.safeParse({}).success, false);
  assert.equal(startPathSchema.safeParse({ path: 'ai_discovery', projectId: 'x' }).success, false);
});

test('the message schema trims, limits the length and refuses extra fields', () => {
  assert.equal(discoveryMessageSchema.parse({ content: '  hello  ' }).content, 'hello');
  assert.equal(discoveryMessageSchema.safeParse({ content: '   ' }).success, false);
  assert.equal(discoveryMessageSchema.safeParse({ content: 'x'.repeat(DISCOVERY_LIMITS.messageMax + 1) }).success, false);
  assert.equal(discoveryMessageSchema.safeParse({ content: 5 }).success, false);
  assert.equal(discoveryMessageSchema.safeParse({ content: 'hi', role: 'assistant' }).success, false);
});

test('the discoveryProfiles model enforces its limits', () => {
  const valid = new DiscoveryProfile({ projectId: 'a'.repeat(24), path: 'ai_discovery' });
  assert.equal(valid.validateSync(), undefined);
  assert.deepEqual(valid.toObject().skills, []);

  const badPath = new DiscoveryProfile({ projectId: 'a'.repeat(24), path: 'nope' });
  assert.ok(badPath.validateSync()?.errors.path);

  const noProject = new DiscoveryProfile({ path: 'ai_discovery' });
  assert.ok(noProject.validateSync()?.errors.projectId);

  const tooMany = new DiscoveryProfile({
    projectId: 'a'.repeat(24),
    skills: Array.from({ length: 16 }, (_, index) => `s${index}`)
  });
  assert.ok(tooMany.validateSync()?.errors.skills);

  const badSkip = new DiscoveryProfile({ projectId: 'a'.repeat(24), skippedFields: ['domain'] });
  assert.ok(badSkip.validateSync());

  const unique = DiscoveryProfile.schema.path('projectId').options.unique;
  assert.equal(unique, true);
});
