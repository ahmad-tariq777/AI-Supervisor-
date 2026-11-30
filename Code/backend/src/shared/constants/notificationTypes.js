export const NOTIFICATION_TYPE = Object.freeze({
  SYSTEM: 'system',
  ACCOUNT: 'account',
  INVITATION: 'invitation',
  ASSIGNMENT: 'assignment',
  DEADLINE: 'deadline',
  DELAY_ALERT: 'delay_alert',
  BLOCKER: 'blocker',
  SUBMISSION: 'submission',
  VERIFICATION: 'verification',
  REVIEW: 'review',
  AI_JOB: 'ai_job',
  COMPLETION: 'completion',
  CERTIFICATE: 'certificate'
});

export const NOTIFICATION_TYPE_VALUES = Object.freeze(Object.values(NOTIFICATION_TYPE));
