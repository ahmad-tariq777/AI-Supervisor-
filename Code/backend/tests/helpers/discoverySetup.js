import { createAiGatewayService } from '../../src/modules/aiGateway/aiGateway.service.js';
import { createContextBuilder } from '../../src/modules/aiGateway/contextBuilder.js';
import { createResultValidator } from '../../src/modules/aiGateway/resultValidator.js';
import { createDiscoveryService } from '../../src/modules/discovery/discovery.service.js';
import { createIdeasService } from '../../src/modules/discovery/ideas.service.js';
import { createFakeAiInteractionLogModel } from './fakeAiInteractionLogModel.js';
import { createFakeAiJobModel } from './fakeAiJobModel.js';
import { createFakeDiscoveryProfileModel } from './fakeDiscoveryProfileModel.js';
import { createFakeIdeaModel } from './fakeIdeaModel.js';
import { createFakeProjectModel } from './fakeProjectModel.js';
import { createFakeTeamModel } from './fakeTeamModel.js';

export const silent = { info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };
export const student = { id: 'user-1', role: 'student' };

export const emptyProfileUpdate = {
  domain: '',
  interests: [],
  skills: [],
  targetUsers: [],
  region: '',
  budget: '',
  resources: [],
  constraints: []
};

export const fullProfile = {
  domain: 'Health',
  interests: ['AI'],
  skills: ['Python'],
  targetUsers: ['Nurses'],
  region: 'Pakistan',
  budget: 'none',
  resources: ['Laptop'],
  constraints: ['Open source only'],
  confirm: false
};

export const ideaInput = {
  title: 'Ward Round Assistant',
  problemStatement: 'Nurses lose time collecting patient notes during ward rounds.',
  targetUsers: 'Ward nurses in public hospitals',
  proposedSolution: 'A mobile app that gathers vitals and notes into one shared round sheet.'
};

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

export async function setupDiscovery({ replies = [], aiEnabled = true, projectOverrides = {} } = {}) {
  const jobModel = createFakeAiJobModel();
  const interactionLogModel = createFakeAiInteractionLogModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();
  const profileModel = createFakeDiscoveryProfileModel();
  const ideaModel = createFakeIdeaModel();

  const project = await projectModel.create({
    title: 'Campus Helper',
    creatorId: student.id,
    mode: 'individual',
    stage: 'Idea Discovery',
    ...projectOverrides
  });

  const calls = [];
  const queue = [...replies];
  const state = { enabled: aiEnabled };
  const aiClient = {
    async call(path, envelope) {
      calls.push({ path, envelope });
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return envelopeResponse(envelope, next);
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
  const discovery = createDiscoveryService({
    profileModel,
    jobModel,
    gateway,
    log: silent,
    newTurnId: () => `turn-${String(++turn).padStart(8, '0')}`
  });
  discovery.registerAiHandlers();

  const ideas = createIdeasService({ ideaModel, projectModel, log: silent });

  return { discovery, ideas, gateway, profileModel, ideaModel, projectModel, jobModel, project, calls, queue, state };
}
