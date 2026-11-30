import { z } from 'zod';
import { AppError } from '../../shared/errors/AppError.js';
import { ErrorCodes } from '../../shared/errors/errorCodes.js';
import {
  AI_TASK_TYPE_VALUES,
  MAX_RESULT_CHARS,
  SOURCE_ID_PATTERN
} from '../../shared/constants/aiTasks.js';
import { secretFilter as defaultSecretFilter } from './secretFilter.js';

const MAX_DEPTH = 20;
const MAX_ISSUES = 20;

export class ResultValidationError extends AppError {
  constructor(issues) {
    super(ErrorCodes.AI_RESULT_INVALID, 'The AI result did not pass validation', {
      details: issues.slice(0, MAX_ISSUES)
    });
    this.name = 'ResultValidationError';
    this.issues = issues.slice(0, MAX_ISSUES);
    this.retryable = true;
  }
}

const responseSchema = z.object({
  requestId: z.string(),
  taskType: z.string(),
  promptVersion: z.string(),
  result: z.record(z.unknown()),
  model: z.string().min(1),
  parameters: z.object({
    temperature: z.number().min(0).max(1),
    numCtx: z.number().int().positive()
  }),
  mlVersions: z.record(z.string()).default({}),
  sourceIds: z.array(z.string().regex(SOURCE_ID_PATTERN)).default([]),
  validated: z.boolean(),
  attempts: z.number().int().min(1).default(1),
  timings: z.object({
    totalMs: z.number().min(0),
    modelMs: z.number().min(0).default(0),
    loadMs: z.number().min(0).default(0)
  })
});

const issue = (path, message) => ({ path, message });

function inspect(value, path, depth, found) {
  if (value === null || typeof value !== 'object') return;
  if (depth > MAX_DEPTH) {
    found.issues.push(issue(path || '(root)', 'The result is nested too deeply'));
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => inspect(item, `${path}[${index}]`, depth + 1, found));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (key === '__proto__' || key.startsWith('$') || key.includes('.')) {
      found.issues.push(issue(childPath, 'This field name is not allowed'));
      continue;
    }
    if (key === 'sourceId' && typeof child === 'string') found.references.push([childPath, child]);
    if (key === 'sourceIds' && Array.isArray(child)) {
      child.forEach((item, index) => {
        if (typeof item === 'string') found.references.push([`${childPath}[${index}]`, item]);
      });
    }
    inspect(child, childPath, depth + 1, found);
  }
}

export function createResultValidator({ secretFilter = defaultSecretFilter, rules = {} } = {}) {
  const taskRules = new Map(Object.entries(rules).map(([type, list]) => [type, [...list]]));

  function registerRule(taskType, rule) {
    if (!AI_TASK_TYPE_VALUES.includes(taskType)) {
      throw new TypeError(`Unknown AI task type ${taskType}`);
    }
    if (typeof rule !== 'function') throw new TypeError('A result rule must be a function');
    taskRules.set(taskType, [...(taskRules.get(taskType) ?? []), rule]);
  }

  function validate({ envelope, response }) {
    const parsed = responseSchema.safeParse(response);
    if (!parsed.success) {
      throw new ResultValidationError(
        parsed.error.issues.map((item) => issue(item.path.join('.') || '(root)', item.message))
      );
    }

    const data = parsed.data;
    const issues = [];

    if (data.requestId !== envelope.requestId) {
      issues.push(issue('requestId', 'The response belongs to a different request'));
    }
    if (data.taskType !== envelope.taskType) {
      issues.push(issue('taskType', 'The response is for a different task'));
    }
    if (data.promptVersion !== envelope.promptVersion) {
      issues.push(issue('promptVersion', 'The response used a different prompt version'));
    }
    if (data.validated !== true) {
      issues.push(issue('validated', 'The AI service did not validate this output'));
    }
    if (JSON.stringify(data.result).length > MAX_RESULT_CHARS) {
      issues.push(issue('result', 'The result is too large'));
    }

    const found = { issues: [], references: [] };
    inspect(data.result, '', 0, found);
    issues.push(...found.issues);

    const retrieved = new Set(data.sourceIds);
    for (const [path, sourceId] of found.references) {
      if (!retrieved.has(sourceId)) {
        issues.push(issue(path, 'The result cites a source that was not retrieved'));
      }
    }

    if (issues.length === 0) {
      for (const rule of taskRules.get(envelope.taskType) ?? []) {
        try {
          const problems = rule({ result: data.result, response: data, envelope }) ?? [];
          for (const problem of problems) {
            issues.push(
              typeof problem === 'string' ? issue('result', problem) : issue(problem.path, problem.message)
            );
          }
        } catch {
          issues.push(issue('result', 'A business rule could not be applied to the result'));
        }
      }
    }

    if (issues.length > 0) throw new ResultValidationError(issues);

    const { value: result, redactions } = secretFilter.filter(data.result);

    return {
      result,
      redactions,
      model: data.model,
      parameters: data.parameters,
      mlVersions: data.mlVersions,
      sourceIds: data.sourceIds,
      attempts: data.attempts,
      timings: data.timings
    };
  }

  return { validate, registerRule };
}

export const resultValidator = createResultValidator();
