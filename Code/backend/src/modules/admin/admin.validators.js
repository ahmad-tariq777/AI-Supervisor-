import { z } from 'zod';
import { AI_CONFIG_LIMITS } from '../../shared/constants/aiConfig.js';
import { AI_TASK_TYPE_VALUES } from '../../shared/constants/aiTasks.js';
import {
  AUDIT_OUTCOME_VALUES,
  ROLE_CHANGE_CATEGORY_VALUES
} from '../../shared/constants/auditActions.js';
import { ROLE_VALUES } from '../../shared/constants/roles.js';
import { PROJECT_MODE_VALUES, PROJECT_STAGE_VALUES } from '../../shared/constants/statuses.js';
import { paginationFields } from '../../shared/utils/pagination.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}(:[A-Za-z0-9._-]{1,50})?$/;
const KEEP_ALIVE = /^(-1|[0-9]{1,4}(s|m|h))$/;
const DOMAIN =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ACTION_NAME = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const BLOCKED_HOSTS = ['metadata.google.internal', '0.0.0.0'];

const objectId = (label) => z.string().regex(OBJECT_ID, `${label} is not valid`);

const isBlockedHost = (hostname) =>
  BLOCKED_HOSTS.includes(hostname) || hostname.startsWith('169.254.');

const ollamaBaseUrlSchema = z
  .string({
    required_error: 'Ollama address is required',
    invalid_type_error: 'Ollama address must be text'
  })
  .trim()
  .min(1, 'Ollama address is required')
  .max(200, 'Ollama address must be at most 200 characters')
  .superRefine((value, ctx) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Ollama address must be a valid URL such as http://127.0.0.1:11434'
      });
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Ollama address must use http or https' });
    }
    if (url.username || url.password) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Ollama address must not contain credentials' });
    }
    if (url.search || url.hash || url.pathname.replace(/\/+$/, '') !== '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Ollama address must be the server address only, without a path or query'
      });
    }
    if (isBlockedHost(url.hostname)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'This Ollama address is not allowed' });
    }
  })
  .transform((value) => value.replace(/\/+$/, ''));

const modelNameSchema = (label) =>
  z
    .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
    .trim()
    .regex(MODEL_NAME, `${label} is not a valid model name such as llama3.2:3b`);

const numberIn = (label, { min, max }, { integer = false } = {}) => {
  let schema = z.number({
    required_error: `${label} is required`,
    invalid_type_error: `${label} must be a number`
  });
  if (integer) schema = schema.int(`${label} must be a whole number`);
  return schema
    .min(min, `${label} must be at least ${min}`)
    .max(max, `${label} must be at most ${max}`);
};

const domainListSchema = (label) =>
  z
    .array(
      z
        .string({ invalid_type_error: `${label} must contain text` })
        .trim()
        .toLowerCase()
        .regex(DOMAIN, `${label} must contain domain names such as arxiv.org`),
      { invalid_type_error: `${label} must be a list` }
    )
    .max(AI_CONFIG_LIMITS.domains, `${label} can hold at most ${AI_CONFIG_LIMITS.domains} domains`)
    .transform((domains) => [...new Set(domains)]);

const parametersShape = {
  numCtx: numberIn('Context window', AI_CONFIG_LIMITS.numCtx, { integer: true }),
  temperatureStructured: numberIn('Structured temperature', AI_CONFIG_LIMITS.temperature),
  temperatureConversation: numberIn('Conversation temperature', AI_CONFIG_LIMITS.temperature),
  keepAlive: z
    .string({ invalid_type_error: 'Keep-alive must be text' })
    .trim()
    .regex(KEEP_ALIVE, 'Keep-alive must look like 30m, 2h, 90s or -1'),
  maxConcurrentGenerations: numberIn(
    'Concurrent generations',
    AI_CONFIG_LIMITS.maxConcurrentGenerations,
    { integer: true }
  )
};

const ragShape = {
  enabled: z.boolean({ invalid_type_error: 'RAG enabled must be true or false' }),
  embeddingModel: modelNameSchema('Embedding model'),
  chunkSize: numberIn('Chunk size', AI_CONFIG_LIMITS.chunkSize, { integer: true }),
  chunkOverlapPercent: numberIn('Chunk overlap', AI_CONFIG_LIMITS.chunkOverlapPercent),
  topK: numberIn('Number of retrieved chunks', AI_CONFIG_LIMITS.topK, { integer: true }),
  minRelevanceScore: numberIn('Minimum relevance score', AI_CONFIG_LIMITS.minRelevanceScore),
  allowedDomains: domainListSchema('Allowed domains'),
  deniedDomains: domainListSchema('Denied domains')
};

export const aiConfigSchema = z
  .object({
    ollamaBaseUrl: ollamaBaseUrlSchema,
    modelName: modelNameSchema('Model name'),
    isEnabled: z.boolean({ invalid_type_error: 'Enabled must be true or false' }),
    parameters: z.object(parametersShape).strict(),
    rag: z
      .object(ragShape)
      .strict()
      .superRefine((rag, ctx) => {
        const denied = new Set(rag.deniedDomains);
        const overlap = rag.allowedDomains.filter((domain) => denied.has(domain));
        if (overlap.length > 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deniedDomains'],
            message: `A domain cannot be both allowed and denied: ${overlap.join(', ')}`
          });
        }
      })
  })
  .strict();

export const updateAiConfigSchema = z
  .object({
    ollamaBaseUrl: ollamaBaseUrlSchema.optional(),
    modelName: modelNameSchema('Model name').optional(),
    isEnabled: z.boolean({ invalid_type_error: 'Enabled must be true or false' }).optional(),
    parameters: z.object(parametersShape).partial().strict().optional(),
    rag: z.object(ragShape).partial().strict().optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one setting to update'
  });

export const updateSettingsSchema = z
  .object({
    supervisorApprovalRequired: z
      .boolean({ invalid_type_error: 'Supervisor approval must be true or false' })
      .optional(),
    notifications: z
      .object({
        emailEnabled: z.boolean({ invalid_type_error: 'Email notifications must be true or false' }).optional()
      })
      .strict()
      .optional()
  })
  .strict()
  .refine(
    (value) =>
      value.supervisorApprovalRequired !== undefined ||
      value.notifications?.emailEnabled !== undefined,
    { message: 'Provide at least one setting to update' }
  );

const dateRange = {
  from: z.coerce.date({ invalid_type_error: 'From must be a valid date' }).optional(),
  to: z.coerce.date({ invalid_type_error: 'To must be a valid date' }).optional()
};

const requireOrderedRange = (value) => !value.from || !value.to || value.from <= value.to;
const orderedRangeMessage = { message: 'From must not be later than To', path: ['from'] };

export const aiStatusQuerySchema = z
  .object({
    probe: z
      .enum(['true', 'false'], { errorMap: () => ({ message: 'probe must be true or false' }) })
      .transform((value) => value === 'true')
      .default('false'),
    windowHours: z.coerce
      .number()
      .int()
      .min(1, 'Window must be at least 1 hour')
      .max(24 * 30, 'Window must be at most 720 hours')
      .default(24)
  })
  .strict();

export const statsQuerySchema = z
  .object({
    windowDays: z.coerce
      .number()
      .int()
      .min(1, 'Window must be at least 1 day')
      .max(365, 'Window must be at most 365 days')
      .default(30)
  })
  .strict();

export const listAuditQuerySchema = z
  .object({
    ...paginationFields({ defaultLimit: 50 }),
    actorId: objectId('Actor id').optional(),
    actorRole: z
      .enum(ROLE_VALUES, { errorMap: () => ({ message: `Actor role must be one of: ${ROLE_VALUES.join(', ')}` }) })
      .optional(),
    action: z.string().trim().max(100).regex(ACTION_NAME, 'Action is not valid').optional(),
    outcome: z
      .enum(AUDIT_OUTCOME_VALUES, {
        errorMap: () => ({ message: `Outcome must be one of: ${AUDIT_OUTCOME_VALUES.join(', ')}` })
      })
      .optional(),
    targetType: z.string().trim().min(1).max(60).optional(),
    targetId: z.string().trim().min(1).max(100).optional(),
    projectId: objectId('Project id').optional(),
    ...dateRange
  })
  .strict()
  .refine(requireOrderedRange, orderedRangeMessage);

export const listRoleChangesQuerySchema = z
  .object({
    ...paginationFields({ defaultLimit: 50 }),
    category: z
      .enum(ROLE_CHANGE_CATEGORY_VALUES, {
        errorMap: () => ({
          message: `Category must be one of: ${ROLE_CHANGE_CATEGORY_VALUES.join(', ')}`
        })
      })
      .optional(),
    targetId: objectId('User id').optional(),
    actorId: objectId('Actor id').optional(),
    ...dateRange
  })
  .strict()
  .refine(requireOrderedRange, orderedRangeMessage);

export const listAiLogsQuerySchema = z
  .object({
    ...paginationFields({ defaultLimit: 50 }),
    taskType: z
      .enum(AI_TASK_TYPE_VALUES, {
        errorMap: () => ({ message: `Task type must be one of: ${AI_TASK_TYPE_VALUES.join(', ')}` })
      })
      .optional(),
    outcome: z
      .enum(['succeeded', 'failed'], { errorMap: () => ({ message: 'Outcome must be succeeded or failed' }) })
      .optional(),
    projectId: objectId('Project id').optional(),
    jobId: objectId('Job id').optional(),
    ...dateRange
  })
  .strict()
  .refine(requireOrderedRange, orderedRangeMessage);

export const oversightProjectsQuerySchema = z
  .object({
    ...paginationFields(),
    stage: z.enum(PROJECT_STAGE_VALUES, {
      errorMap: () => ({ message: `Stage must be one of: ${PROJECT_STAGE_VALUES.join(', ')}` })
    }).optional(),
    mode: z.enum(PROJECT_MODE_VALUES, {
      errorMap: () => ({ message: `Mode must be one of: ${PROJECT_MODE_VALUES.join(', ')}` })
    }).optional(),
    search: z.string().trim().min(1, 'Search cannot be empty').max(100).optional()
  })
  .strict();

export const oversightTeamsQuerySchema = z.object({ ...paginationFields() }).strict();

export const projectIdParamSchema = z
  .object({ id: objectId('Project id') })
  .strict();
