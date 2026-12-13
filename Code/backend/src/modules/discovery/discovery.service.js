import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/AppError.js';
import { AI_TASK_TYPE } from '../../shared/constants/aiTasks.js';
import {
  DISCOVERY_FIELD_VALUES,
  DISCOVERY_LIMITS,
  DISCOVERY_PATH,
  DISCOVERY_ROLE,
  LIST_FIELDS,
  OPTIONAL_FIELDS,
  TEXT_FIELDS
} from '../../shared/constants/discovery.js';
import { AI_JOB_ACTIVE_STATUS_VALUES, PROJECT_STAGE } from '../../shared/constants/statuses.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { AiJob } from '../aiGateway/aiJob.model.js';
import { aiGatewayService } from '../aiGateway/aiGateway.service.js';
import { secretFilter as defaultSecretFilter } from '../aiGateway/secretFilter.js';
import { DiscoveryProfile } from './discoveryProfile.model.js';
import {
  checkProfile,
  cleanText,
  isFieldFilled,
  mergeProfile,
  normalizeProfile,
  openingMessage,
  questionFor
} from './profileRules.js';

const COLLECTION_NAME = 'discoveryProfiles';
const NOT_STARTED_MESSAGE = 'Discovery has not been started for this project';
const REQUIRED_FIELD_MESSAGES = Object.freeze({
  domain: 'Domain is required before you can confirm',
  skills: 'Add at least one skill before you can confirm',
  targetUsers: 'Add at least one group of target users before you can confirm',
  budget: 'Budget is required before you can confirm'
});
const ASSISTANT_MESSAGE_MAX = 800;

const idOf = (doc) => String(doc.id ?? doc._id);
const idOrNull = (value) => (value ? String(value) : null);

function profileFields(doc) {
  return normalizeProfile({
    domain: doc.domain,
    interests: [...(doc.interests ?? [])],
    skills: [...(doc.skills ?? [])],
    targetUsers: [...(doc.targetUsers ?? [])],
    region: doc.region,
    budget: doc.budget,
    resources: [...(doc.resources ?? [])],
    constraints: [...(doc.constraints ?? [])]
  });
}

export function publicDiscovery(doc) {
  const profile = profileFields(doc);
  const skippedFields = [...(doc.skippedFields ?? [])];
  const check = checkProfile(profile, skippedFields);
  return {
    id: idOf(doc),
    projectId: String(doc.projectId),
    path: doc.path,
    profile,
    skippedFields,
    missingFields: check.missingFields,
    missingRequired: check.missingRequired,
    readyForResearch: check.readyForResearch,
    complete: check.complete,
    messages: (doc.messages ?? []).map((message) => ({
      role: message.role,
      content: message.content,
      field: message.field ?? null,
      createdAt: message.createdAt
    })),
    activeJobId: idOrNull(doc.activeJobId),
    confirmedAt: doc.confirmedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

export function buildDiscoveryInput(doc, pendingMessage = null) {
  const profile = profileFields(doc);
  const skippedFields = [...(doc.skippedFields ?? [])];
  const { missingFields } = checkProfile(profile, skippedFields);
  const turns = [...(doc.messages ?? []), ...(pendingMessage ? [pendingMessage] : [])]
    .slice(-DISCOVERY_LIMITS.contextMessages)
    .map((message) => ({
      speaker: message.role,
      content: message.content,
      ...(message.field ? { field: message.field } : {})
    }));
  return {
    conversation: turns,
    missingFields,
    profile: { ...profile, skippedFields }
  };
}

export function createDiscoveryService({
  profileModel,
  jobModel,
  gateway,
  secretFilter = defaultSecretFilter,
  log = defaultLogger,
  newTurnId = randomUUID,
  now = () => new Date()
}) {
  function assertDiscoveryStage(project) {
    if (project.stage !== PROJECT_STAGE.IDEA_DISCOVERY) {
      throw AppError.conflict('Idea discovery is only available while the project is in the Idea Discovery stage');
    }
  }

  async function requireProfile(project) {
    const doc = await profileModel.findOne({ projectId: idOf(project) });
    if (!doc) throw AppError.notFound(NOT_STARTED_MESSAGE);
    return doc;
  }

  function openingFor(doc) {
    const opening = openingMessage(profileFields(doc), [...(doc.skippedFields ?? [])]);
    return {
      role: DISCOVERY_ROLE.ASSISTANT,
      content: opening.content,
      field: opening.field,
      jobId: null,
      createdAt: now()
    };
  }

  async function startPath(project, path) {
    assertDiscoveryStage(project);
    const projectId = idOf(project);
    const existing = await profileModel.findOne({ projectId });

    if (!existing) {
      const draft = { projectId, path, messages: [] };
      if (path === DISCOVERY_PATH.AI_DISCOVERY) draft.messages = [openingFor({})];
      const created = await profileModel.create(draft);
      return { discovery: publicDiscovery(created), created: true };
    }

    const needsOpening =
      path === DISCOVERY_PATH.AI_DISCOVERY && (existing.messages ?? []).length === 0;

    if (existing.path === path && !needsOpening) {
      return { discovery: publicDiscovery(existing), created: false };
    }

    if (existing.path !== path && project.selectedIdeaId) {
      throw AppError.conflict('An idea has already been selected, so the path can no longer be changed');
    }

    const update = { $set: { path } };
    if (needsOpening) update.$push = { messages: openingFor(existing) };
    const updated = await profileModel.findOneAndUpdate({ _id: idOf(existing) }, update, {
      new: true,
      runValidators: true
    });
    return { discovery: publicDiscovery(updated ?? existing), created: false };
  }

  async function getDiscovery(project) {
    return publicDiscovery(await requireProfile(project));
  }

  async function assertNoActiveJob(doc) {
    if (!doc.activeJobId) return;
    const job = await jobModel.findById(String(doc.activeJobId));
    if (job && AI_JOB_ACTIVE_STATUS_VALUES.includes(job.status)) {
      throw AppError.conflict('The AI is still answering your previous message');
    }
  }

  async function sendMessage(actor, project, content, { requestId } = {}) {
    assertDiscoveryStage(project);
    const doc = await requireProfile(project);

    if (doc.path !== DISCOVERY_PATH.AI_DISCOVERY) {
      throw AppError.conflict('AI discovery was not chosen for this project');
    }
    if ((doc.messages ?? []).length + 2 > DISCOVERY_LIMITS.maxMessages) {
      throw AppError.conflict('The conversation is full. Review your profile and continue from there');
    }
    await assertNoActiveJob(doc);

    const text = secretFilter.redactText(content).trim();
    if (!text) throw AppError.validation('Message is required');

    const studentMessage = {
      role: DISCOVERY_ROLE.STUDENT,
      content: text.slice(0, DISCOVERY_LIMITS.messageMax),
      field: null,
      jobId: null,
      createdAt: now()
    };
    const input = buildDiscoveryInput(doc, studentMessage);
    const previousTurn = doc.activeTurnId ?? null;
    const turnId = newTurnId();

    const claimed = await profileModel.findOneAndUpdate(
      { _id: idOf(doc), activeTurnId: previousTurn },
      { $set: { activeTurnId: turnId }, $push: { messages: studentMessage } },
      { new: true, runValidators: true }
    );
    if (!claimed) throw AppError.conflict('Another message is being processed. Please try again');

    let job;
    try {
      job = await gateway.createJob({
        taskType: AI_TASK_TYPE.DISCOVERY_CHAT,
        user: actor,
        projectId: idOf(project),
        input,
        requestId: turnId
      });
    } catch (err) {
      await profileModel.findOneAndUpdate(
        { _id: idOf(doc), activeTurnId: turnId },
        { $set: { activeTurnId: previousTurn }, $pop: { messages: 1 } },
        { new: true }
      );
      throw err;
    }

    const tracked = await profileModel.findOneAndUpdate(
      { _id: idOf(doc), activeTurnId: turnId },
      { $set: { activeJobId: job.id } },
      { new: true }
    );

    log.info('discovery.message_queued', { projectId: idOf(project), jobId: job.id });
    return { job, discovery: publicDiscovery(tracked ?? claimed) };
  }

  function redactedProfileInput(input) {
    const raw = {};
    for (const field of TEXT_FIELDS) raw[field] = secretFilter.redactText(input[field] ?? '');
    for (const field of LIST_FIELDS) {
      raw[field] = (input[field] ?? []).map((item) => secretFilter.redactText(item));
    }
    return normalizeProfile(raw);
  }

  async function updateProfile(project, input) {
    assertDiscoveryStage(project);
    const doc = await requireProfile(project);

    if (doc.path !== DISCOVERY_PATH.AI_DISCOVERY) {
      throw AppError.conflict('AI discovery was not chosen for this project');
    }
    await assertNoActiveJob(doc);

    const current = profileFields(doc);
    const next = redactedProfileInput(input);
    const skippedFields = OPTIONAL_FIELDS.filter((field) => !isFieldFilled(next, field));
    const check = checkProfile(next, skippedFields);

    if (input.confirm && !check.readyForResearch) {
      throw AppError.validation(
        'Complete the required fields before confirming your profile',
        check.missingRequired.map((field) => ({
          source: 'body',
          field,
          message: REQUIRED_FIELD_MESSAGES[field]
        }))
      );
    }

    const changed = JSON.stringify(next) !== JSON.stringify(current);
    const set = { ...next, skippedFields };
    if (input.confirm) set.confirmedAt = now();
    else if (changed) set.confirmedAt = null;

    const updated = await profileModel.findOneAndUpdate(
      { _id: idOf(doc), activeTurnId: doc.activeTurnId ?? null },
      { $set: set },
      { new: true, runValidators: true }
    );
    if (!updated) throw AppError.conflict('The conversation changed while you were editing. Please try again');

    log.info('discovery.profile_updated', {
      projectId: idOf(project),
      confirmed: Boolean(input.confirm),
      changed
    });
    return publicDiscovery(updated);
  }

  function chooseAssistantMessage(result, check) {
    const message = cleanText(result?.message, ASSISTANT_MESSAGE_MAX);
    const asked = DISCOVERY_FIELD_VALUES.includes(result?.askedField) ? result.askedField : null;
    const consistent = check.complete ? asked === null : asked !== null && check.missingFields.includes(asked);
    if (message && consistent) return { content: message, field: asked, fallback: false };
    return {
      content: questionFor(check.missingFields),
      field: check.missingFields[0] ?? null,
      fallback: true
    };
  }

  async function applyChatResult({ jobId, projectId, result }) {
    const doc = await profileModel.findOne({ projectId });
    const job = await jobModel.findById(String(jobId));
    if (!doc || !job || !doc.activeTurnId || job.requestId !== doc.activeTurnId) {
      log.warn('discovery.stale_result_ignored', { projectId, jobId });
      return null;
    }

    const currentProfile = profileFields(doc);
    const currentSkips = [...(doc.skippedFields ?? [])];
    const { profile, skippedFields } = mergeProfile(currentProfile, result?.profile, {
      currentSkips,
      requestedSkips: Array.isArray(result?.skippedFields) ? result.skippedFields : []
    });
    const check = checkProfile(profile, skippedFields);
    const reply = chooseAssistantMessage(result, check);
    if (reply.fallback) log.info('discovery.fallback_question_used', { projectId, jobId });

    const updated = await profileModel.findOneAndUpdate(
      { _id: idOf(doc), activeTurnId: doc.activeTurnId },
      {
        $set: {
          ...profile,
          skippedFields,
          activeTurnId: null,
          activeJobId: null,
          ...(JSON.stringify(profile) !== JSON.stringify(currentProfile) ? { confirmedAt: null } : {})
        },
        $push: {
          messages: {
            role: DISCOVERY_ROLE.ASSISTANT,
            content: reply.content,
            field: reply.field,
            jobId: String(jobId),
            createdAt: now()
          }
        }
      },
      { new: true, runValidators: true }
    );
    if (!updated) return null;
    return { collection: COLLECTION_NAME, id: idOf(updated) };
  }

  function registerAiHandlers() {
    gateway.registerTaskHandler(AI_TASK_TYPE.DISCOVERY_CHAT, { persist: applyChatResult });
  }

  return { startPath, getDiscovery, sendMessage, updateProfile, applyChatResult, registerAiHandlers };
}

export const discoveryService = createDiscoveryService({
  profileModel: DiscoveryProfile,
  jobModel: AiJob,
  gateway: aiGatewayService
});

discoveryService.registerAiHandlers();
