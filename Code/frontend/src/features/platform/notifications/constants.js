export const TYPE_LABELS = Object.freeze({
  system: 'System',
  account: 'Account',
  invitation: 'Invitation',
  assignment: 'Assignment',
  deadline: 'Deadline',
  delay_alert: 'Delay alert',
  blocker: 'Blocker',
  submission: 'Submission',
  verification: 'Verification',
  review: 'Review',
  ai_job: 'AI job',
  completion: 'Completion',
  certificate: 'Certificate'
});

export function labelForType(type) {
  return TYPE_LABELS[type] ?? 'Notification';
}
