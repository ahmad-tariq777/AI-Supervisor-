import { z } from 'zod';
import { ASSIGNABLE_ROLES, ROLE_VALUES } from '../../shared/constants/roles.js';
import { paginationFields } from '../../shared/utils/pagination.js';
import {
  PASSWORD_MAX_LENGTH,
  fullNameSchema,
  newPasswordSchema
} from '../auth/auth.validators.js';

export const MAX_SKILLS = 50;
export const MAX_SKILL_LENGTH = 50;

const skillSchema = z
  .string({ required_error: 'Skill is required', invalid_type_error: 'Skill must be text' })
  .trim()
  .min(1, 'Skill cannot be empty')
  .max(MAX_SKILL_LENGTH, `A skill must be at most ${MAX_SKILL_LENGTH} characters`);

export const skillsSchema = z
  .array(skillSchema, { invalid_type_error: 'Skills must be a list' })
  .max(MAX_SKILLS, `A profile can hold at most ${MAX_SKILLS} skills`)
  .transform((skills) => {
    const seen = new Set();
    const unique = [];
    for (const skill of skills) {
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(skill);
    }
    return unique;
  });

export const updateProfileSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    profile: z.object({ skills: skillsSchema.optional() }).strict().optional()
  })
  .strict()
  .refine(
    (value) => value.fullName !== undefined || value.profile?.skills !== undefined,
    { message: 'Provide at least one field to update' }
  );

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, 'Current password is required')
      .max(PASSWORD_MAX_LENGTH, 'Current password is not valid'),
    newPassword: newPasswordSchema
  })
  .strict();

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const REASON_MAX_LENGTH = 500;
export const SEARCH_MAX_LENGTH = 100;

export const userIdParamSchema = z
  .object({
    id: z.string().regex(OBJECT_ID, 'User id is not valid')
  })
  .strict();

const reasonSchema = z
  .string({ invalid_type_error: 'Reason must be text' })
  .trim()
  .min(3, 'Reason must be at least 3 characters')
  .max(REASON_MAX_LENGTH, `Reason must be at most ${REASON_MAX_LENGTH} characters`)
  .optional();

export const listUsersQuerySchema = z
  .object({
    ...paginationFields(),
    search: z
      .string()
      .trim()
      .min(1, 'Search cannot be empty')
      .max(SEARCH_MAX_LENGTH, `Search must be at most ${SEARCH_MAX_LENGTH} characters`)
      .optional(),
    role: z
      .enum(ROLE_VALUES, {
        errorMap: () => ({ message: `Role must be one of: ${ROLE_VALUES.join(', ')}` })
      })
      .optional(),
    isActive: z
      .enum(['true', 'false'], { errorMap: () => ({ message: 'isActive must be true or false' }) })
      .transform((value) => value === 'true')
      .optional()
  })
  .strict();

export const updateUserStatusSchema = z
  .object({
    isActive: z.boolean({
      required_error: 'isActive is required',
      invalid_type_error: 'isActive must be true or false'
    }),
    reason: reasonSchema
  })
  .strict();

export const updateUserRoleSchema = z
  .object({
    role: z.enum(ASSIGNABLE_ROLES, {
      errorMap: (issue, ctx) => ({
        message:
          ctx.data === undefined
            ? 'Role is required'
            : `Role must be one of: ${ASSIGNABLE_ROLES.join(', ')}`
      })
    }),
    reason: reasonSchema
  })
  .strict();
