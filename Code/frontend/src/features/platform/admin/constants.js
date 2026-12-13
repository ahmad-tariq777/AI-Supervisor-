import { ROLES } from '../../../shared/router/roleHome.js';

export const ASSIGNABLE_ROLES = Object.freeze([ROLES.STUDENT, ROLES.SUPERVISOR, ROLES.SUB_ADMIN]);

export const DEMOTION_ROLES = Object.freeze([ROLES.STUDENT, ROLES.SUPERVISOR]);

export const AI_LIMITS = Object.freeze({
  numCtx: Object.freeze({ min: 512, max: 8192 }),
  temperature: Object.freeze({ min: 0, max: 1 }),
  maxConcurrentGenerations: Object.freeze({ min: 1, max: 8 }),
  chunkSize: Object.freeze({ min: 200, max: 2000 }),
  chunkOverlapPercent: Object.freeze({ min: 0, max: 50 }),
  topK: Object.freeze({ min: 1, max: 20 }),
  minRelevanceScore: Object.freeze({ min: 0, max: 1 })
});

export const AI_TASK_LABELS = Object.freeze({
  discovery_chat: 'Discovery conversation',
  research_synthesis: 'Research synthesis',
  idea_generation: 'Idea generation',
  requirements_analysis: 'Requirements analysis',
  scope_acceptance_criteria: 'Scope and acceptance criteria',
  clarification_questions: 'Clarification questions',
  methodology_rationale: 'Methodology rationale',
  timeline_draft: 'Timeline draft',
  plan_phases: 'Plan phases',
  plan_sprints: 'Plan sprints',
  plan_tasks: 'Plan tasks',
  assignment_rationale: 'Assignment rationale',
  risk_explanation: 'Risk explanation',
  blocker_impact: 'Blocker impact',
  corrective_actions: 'Corrective actions',
  criterion_evaluation: 'Criterion evaluation',
  completion_report: 'Completion report'
});

export const AI_TASK_OPTIONS = Object.freeze(
  Object.entries(AI_TASK_LABELS).map(([value, label]) => ({ value, label }))
);

export function taskLabel(taskType) {
  return AI_TASK_LABELS[taskType] ?? taskType;
}

export const AUDIT_ACTION_LABELS = Object.freeze({
  'auth.register': 'Account registered',
  'auth.login': 'Sign-in',
  'auth.password_change': 'Password changed',
  'users.profile_update': 'Profile updated',
  'users.status_change': 'Account status changed',
  'users.role_change': 'Role changed',
  'projects.create': 'Project created',
  'ideas.submit': 'Idea submitted',
  'admin.ai_config_update': 'AI configuration updated',
  'admin.settings_update': 'Platform settings updated',
  'certificates.reissue': 'Certificate re-issued',
  'certificates.revoke': 'Certificate revoked'
});

export const AUDIT_ACTION_OPTIONS = Object.freeze(
  Object.entries(AUDIT_ACTION_LABELS).map(([value, label]) => ({ value, label }))
);

export function actionLabel(action) {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export const AUDIT_OUTCOME_LABELS = Object.freeze({
  success: 'Success',
  failure: 'Failure'
});

export const ROLE_CHANGE_LABELS = Object.freeze({
  promotion: 'Promotion',
  demotion: 'Demotion',
  role_change: 'Role change'
});

export const ROLE_CHANGE_TONES = Object.freeze({
  promotion: 'success',
  demotion: 'warning',
  role_change: 'info'
});

export const HEALTH_LABELS = Object.freeze({
  ok: 'Healthy',
  degraded: 'Degraded',
  down: 'Down',
  disabled: 'Switched off'
});

export const HEALTH_TONES = Object.freeze({
  ok: 'success',
  degraded: 'warning',
  down: 'danger',
  disabled: 'neutral'
});

export const JOB_STATUS_LABELS = Object.freeze({
  queued: 'Queued',
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed'
});

export const SUB_ADMIN_CAN = Object.freeze([
  'View all projects and teams and monitor their status',
  'Manage the Ollama connection, model settings and retrieval settings',
  'Change platform-wide settings, including supervisor approval',
  'View system logs and monitor database, backend and AI service health',
  'View usage and completion statistics'
]);

export const SUB_ADMIN_CANNOT = Object.freeze([
  'Manage user accounts or user roles',
  'Promote, demote or deactivate the Super Admin',
  'View the audit trail or the promotion and demotion records'
]);
