export const AI_TASK_TYPE = Object.freeze({
  DISCOVERY_CHAT: 'discovery_chat',
  RESEARCH_SYNTHESIS: 'research_synthesis',
  IDEA_GENERATION: 'idea_generation',
  REQUIREMENTS_ANALYSIS: 'requirements_analysis',
  SCOPE_ACCEPTANCE_CRITERIA: 'scope_acceptance_criteria',
  CLARIFICATION_QUESTIONS: 'clarification_questions',
  METHODOLOGY_RATIONALE: 'methodology_rationale',
  TIMELINE_DRAFT: 'timeline_draft',
  PLAN_PHASES: 'plan_phases',
  PLAN_SPRINTS: 'plan_sprints',
  PLAN_TASKS: 'plan_tasks',
  ASSIGNMENT_RATIONALE: 'assignment_rationale',
  RISK_EXPLANATION: 'risk_explanation',
  BLOCKER_IMPACT: 'blocker_impact',
  CORRECTIVE_ACTIONS: 'corrective_actions',
  CRITERION_EVALUATION: 'criterion_evaluation',
  COMPLETION_REPORT: 'completion_report'
});

export const AI_TASK_TYPE_VALUES = Object.freeze(Object.values(AI_TASK_TYPE));

export const AI_TASK_ENDPOINTS = Object.freeze({
  [AI_TASK_TYPE.DISCOVERY_CHAT]: '/v1/discovery/chat',
  [AI_TASK_TYPE.RESEARCH_SYNTHESIS]: '/v1/research',
  [AI_TASK_TYPE.IDEA_GENERATION]: '/v1/ideas/generate',
  [AI_TASK_TYPE.REQUIREMENTS_ANALYSIS]: '/v1/requirements/analyze',
  [AI_TASK_TYPE.SCOPE_ACCEPTANCE_CRITERIA]: '/v1/requirements/analyze',
  [AI_TASK_TYPE.CLARIFICATION_QUESTIONS]: '/v1/requirements/analyze',
  [AI_TASK_TYPE.METHODOLOGY_RATIONALE]: '/v1/planning/methodology',
  [AI_TASK_TYPE.TIMELINE_DRAFT]: '/v1/planning/timeline',
  [AI_TASK_TYPE.PLAN_PHASES]: '/v1/plan/generate',
  [AI_TASK_TYPE.PLAN_SPRINTS]: '/v1/plan/generate',
  [AI_TASK_TYPE.PLAN_TASKS]: '/v1/plan/generate',
  [AI_TASK_TYPE.ASSIGNMENT_RATIONALE]: '/v1/assignments/recommend',
  [AI_TASK_TYPE.RISK_EXPLANATION]: '/v1/monitoring/analyze',
  [AI_TASK_TYPE.BLOCKER_IMPACT]: '/v1/monitoring/analyze',
  [AI_TASK_TYPE.CORRECTIVE_ACTIONS]: '/v1/monitoring/analyze',
  [AI_TASK_TYPE.CRITERION_EVALUATION]: '/v1/verification/evaluate',
  [AI_TASK_TYPE.COMPLETION_REPORT]: '/v1/completion/evaluate'
});

export const DEFAULT_PROMPT_VERSION = 'v1';
export const PROMPT_VERSION_PATTERN = /^v[0-9]+$/;
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;
export const SOURCE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
export const MAX_CONTEXT_CHARS = 60000;
export const MAX_RESULT_CHARS = 200000;
