import { AppError } from '../../shared/errors/AppError.js';
import { AI_TASK_TYPE as T, MAX_CONTEXT_CHARS } from '../../shared/constants/aiTasks.js';
import { RELATIONS, resolveProjectAccess } from '../projects/projectAccess.js';
import { Project } from '../projects/project.model.js';
import { Team } from '../teams/team.model.js';
import { secretFilter as defaultSecretFilter } from './secretFilter.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const NOT_FOUND_MESSAGE = 'Project not found';
const ACCOUNT_KEYS = new Set([
  'email',
  'emailaddress',
  'phone',
  'passwordhash',
  'role',
  'isactive',
  'ipaddress',
  'useragent'
]);

const MEMBER_ONLY = Object.freeze([RELATIONS.MEMBER]);

const policy = (inputs, project = []) =>
  Object.freeze({ inputs: Object.freeze(inputs), project: Object.freeze(project), relations: MEMBER_ONLY });

export const CONTEXT_POLICIES = Object.freeze({
  [T.DISCOVERY_CHAT]: policy(['conversation', 'missingFields', 'profile'], ['mode']),
  [T.RESEARCH_SYNTHESIS]: policy(['profile', 'keywords']),
  [T.IDEA_GENERATION]: policy(['profile', 'findings', 'scores'], ['mode']),
  [T.REQUIREMENTS_ANALYSIS]: policy(['idea', 'requirements', 'answers'], ['title', 'description', 'mode']),
  [T.SCOPE_ACCEPTANCE_CRITERIA]: policy(['idea', 'requirements', 'answers'], ['title', 'description', 'mode']),
  [T.CLARIFICATION_QUESTIONS]: policy(['idea', 'requirements', 'answers'], ['title', 'description', 'mode']),
  [T.METHODOLOGY_RATIONALE]: policy(['planningInputs', 'recommendation'], ['mode', 'deadline']),
  [T.TIMELINE_DRAFT]: policy(
    ['planningInputs', 'methodology', 'requirements', 'timeline'],
    ['mode', 'methodology', 'deadline']
  ),
  [T.PLAN_PHASES]: policy(
    ['requirements', 'timeline', 'methodology'],
    ['title', 'mode', 'methodology', 'deadline']
  ),
  [T.PLAN_SPRINTS]: policy(
    ['requirements', 'timeline', 'methodology', 'phases'],
    ['title', 'mode', 'methodology', 'deadline']
  ),
  [T.PLAN_TASKS]: policy(
    ['requirements', 'timeline', 'methodology', 'phase', 'sprint'],
    ['title', 'mode', 'methodology', 'deadline']
  ),
  [T.ASSIGNMENT_RATIONALE]: policy(['task', 'members', 'scores'], ['title', 'methodology']),
  [T.RISK_EXPLANATION]: policy(['signals', 'workload', 'scores'], ['title', 'stage', 'methodology', 'deadline']),
  [T.BLOCKER_IMPACT]: policy(['blocker', 'task', 'signals'], ['title', 'stage', 'methodology', 'deadline']),
  [T.CORRECTIVE_ACTIONS]: policy(
    ['signals', 'workload', 'scores', 'blockers'],
    ['title', 'stage', 'methodology', 'deadline']
  ),
  [T.CRITERION_EVALUATION]: policy(['criterion', 'evidence']),
  [T.COMPLETION_REPORT]: policy(['verification', 'deliverables', 'summary'], ['title', 'mode', 'deadline'])
});

function isPlainObject(value) {
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripAccountFields(value) {
  if (Array.isArray(value)) return value.map(stripAccountFields);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  if (typeof value.toJSON === 'function' && !isPlainObject(value)) return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (ACCOUNT_KEYS.has(key.toLowerCase())) continue;
    out[key] = stripAccountFields(child);
  }
  return out;
}

function pickProject(project, fields) {
  const summary = {};
  for (const field of fields) {
    const value = project[field];
    if (value === undefined || value === null || value === '') continue;
    summary[field] = value instanceof Date ? value.toISOString() : value;
  }
  return summary;
}

export function createContextBuilder({
  projectModel = Project,
  teamModel = Team,
  secretFilter = defaultSecretFilter,
  policies = CONTEXT_POLICIES
} = {}) {
  async function build({ taskType, user, projectId, input = {} }) {
    const taskPolicy = policies[taskType];
    if (!taskPolicy) throw new TypeError(`No context policy for task type ${taskType}`);
    if (!user?.id) throw AppError.unauthenticated();
    if (!OBJECT_ID.test(String(projectId))) throw AppError.notFound(NOT_FOUND_MESSAGE);
    if (!isPlainObject(input)) throw AppError.validation('The AI input must be an object');

    const project = await projectModel.findById(projectId);
    if (!project) throw AppError.notFound(NOT_FOUND_MESSAGE);

    const team = await teamModel.findOne({ projectId: project._id });
    const access = resolveProjectAccess({ project, team, user });
    if (!access) throw AppError.notFound(NOT_FOUND_MESSAGE);
    if (!taskPolicy.relations.includes(access.relation)) throw AppError.forbidden();

    const allowed = new Set(taskPolicy.inputs);
    const kept = {};
    const droppedKeys = [];
    for (const key of Object.keys(input)) {
      if (allowed.has(key)) kept[key] = input[key];
      else droppedKeys.push(key);
    }

    const summary = pickProject(project, taskPolicy.project);
    const raw = {
      ...stripAccountFields(kept),
      ...(Object.keys(summary).length > 0 ? { project: summary } : {})
    };

    const { value: context, redactions } = secretFilter.filter(raw);
    if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) {
      throw AppError.validation('The data for this AI request is too large');
    }

    return { context, project, access, droppedKeys, redactions };
  }

  return { build };
}

export const contextBuilder = createContextBuilder();
