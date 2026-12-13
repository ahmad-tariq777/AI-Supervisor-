import { z } from 'zod';
import { DISCOVERY_LIMITS, DISCOVERY_PATH_VALUES } from '../../shared/constants/discovery.js';
import { IDEA_LIMITS } from '../../shared/constants/ideas.js';
import { cleanLine, cleanParagraph } from './ideaRules.js';

export const projectIdParamSchema = z
  .object({
    id: z.string().regex(/^[0-9a-f]{24}$/i, 'Project id is not valid')
  })
  .strict();

export const startPathSchema = z
  .object({
    path: z.enum(DISCOVERY_PATH_VALUES, {
      errorMap: (issue, ctx) => ({
        message:
          ctx.data === undefined
            ? 'Path is required'
            : `Path must be one of: ${DISCOVERY_PATH_VALUES.join(', ')}`
      })
    })
  })
  .strict();

export const discoveryMessageSchema = z
  .object({
    content: z
      .string({ required_error: 'Message is required', invalid_type_error: 'Message must be text' })
      .trim()
      .min(1, 'Message is required')
      .max(DISCOVERY_LIMITS.messageMax, `Message must be at most ${DISCOVERY_LIMITS.messageMax} characters`)
  })
  .strict();

const requiredText = (label, { min = 1, max }) =>
  z.preprocess(
    cleanLine,
    z
      .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
      .min(1, `${label} is required`)
      .min(min, `${label} must be at least ${min} characters`)
      .max(max, `${label} must be at most ${max} characters`)
  );

const requiredParagraph = (label, { min, max }) =>
  z.preprocess(
    cleanParagraph,
    z
      .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
      .min(1, `${label} is required`)
      .min(min, `${label} must be at least ${min} characters`)
      .max(max, `${label} must be at most ${max} characters`)
  );

export const submitIdeaSchema = z
  .object({
    title: requiredText('Title', { min: IDEA_LIMITS.titleMin, max: IDEA_LIMITS.titleMax }),
    problemStatement: requiredParagraph('Problem', {
      min: IDEA_LIMITS.problemMin,
      max: IDEA_LIMITS.problemMax
    }),
    targetUsers: requiredParagraph('Target users', {
      min: IDEA_LIMITS.targetUsersMin,
      max: IDEA_LIMITS.targetUsersMax
    }),
    proposedSolution: requiredParagraph('Proposed solution', {
      min: IDEA_LIMITS.solutionMin,
      max: IDEA_LIMITS.solutionMax
    })
  })
  .strict();

const profileText = (label, max) =>
  z.preprocess(
    cleanLine,
    z
      .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
      .max(max, `${label} must be at most ${max} characters`)
  );

const profileList = (label) =>
  z
    .array(
      z
        .string({ invalid_type_error: `${label} items must be text` })
        .max(DISCOVERY_LIMITS.listItemMax, `Each ${label.toLowerCase()} item must be at most ${DISCOVERY_LIMITS.listItemMax} characters`),
      { required_error: `${label} is required`, invalid_type_error: `${label} must be a list` }
    )
    .max(DISCOVERY_LIMITS.listMaxItems, `${label} can hold at most ${DISCOVERY_LIMITS.listMaxItems} items`);

export const updateProfileSchema = z
  .object({
    domain: profileText('Domain', DISCOVERY_LIMITS.textMax.domain),
    interests: profileList('Interests'),
    skills: profileList('Skills'),
    targetUsers: profileList('Target users'),
    region: profileText('Region', DISCOVERY_LIMITS.textMax.region),
    budget: profileText('Budget', DISCOVERY_LIMITS.textMax.budget),
    resources: profileList('Resources'),
    constraints: profileList('Constraints'),
    confirm: z.boolean({ invalid_type_error: 'Confirm must be true or false' }).optional().default(false)
  })
  .strict();
