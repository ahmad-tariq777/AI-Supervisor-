import { IDEA_LIMITS, PROFILE_FIELDS, PROFILE_LIMITS } from '../constants.js';

const collapse = (value) => value.replace(/\s+/g, ' ').trim();

export function profileFromDiscovery(discovery) {
  const profile = discovery?.profile ?? {};
  const form = {};
  for (const field of PROFILE_FIELDS) {
    form[field.key] = field.kind === 'list' ? [...(profile[field.key] ?? [])] : (profile[field.key] ?? '');
  }
  return form;
}

export function cleanProfile(form) {
  const clean = {};
  for (const field of PROFILE_FIELDS) {
    clean[field.key] =
      field.kind === 'list' ? form[field.key].map(collapse).filter(Boolean) : collapse(form[field.key] ?? '');
  }
  return clean;
}

export function sameProfile(a, b) {
  return JSON.stringify(cleanProfile(a)) === JSON.stringify(cleanProfile(b));
}

export function validateProfile(form, { confirm = false } = {}) {
  const errors = {};
  const clean = cleanProfile(form);

  for (const field of PROFILE_FIELDS) {
    const value = clean[field.key];
    if (field.kind === 'text') {
      if (value.length > field.max) errors[field.key] = `${field.summary} must be at most ${field.max} characters`;
    } else {
      if (value.length > PROFILE_LIMITS.listItems) {
        errors[field.key] = `${field.summary} can hold at most ${PROFILE_LIMITS.listItems} entries`;
      } else if (value.some((item) => item.length > PROFILE_LIMITS.listItem)) {
        errors[field.key] = `Each entry must be at most ${PROFILE_LIMITS.listItem} characters`;
      }
    }
    if (confirm && field.required && !errors[field.key]) {
      if (value.length === 0) errors[field.key] = `${field.summary} is required before you can confirm`;
    }
  }
  return errors;
}

export function cleanIdea(form) {
  return {
    title: collapse(form.title),
    problemStatement: form.problemStatement.trim(),
    targetUsers: form.targetUsers.trim(),
    proposedSolution: form.proposedSolution.trim()
  };
}

export function validateIdea(form) {
  const idea = cleanIdea(form);
  const errors = {};

  if (!idea.title) errors.title = 'Title is required';
  else if (idea.title.length < IDEA_LIMITS.titleMin) errors.title = `Title must be at least ${IDEA_LIMITS.titleMin} characters`;
  else if (idea.title.length > IDEA_LIMITS.titleMax) errors.title = `Title must be at most ${IDEA_LIMITS.titleMax} characters`;

  if (!idea.problemStatement) errors.problemStatement = 'Problem is required';
  else if (idea.problemStatement.length < IDEA_LIMITS.problemMin) {
    errors.problemStatement = `Problem must be at least ${IDEA_LIMITS.problemMin} characters`;
  } else if (idea.problemStatement.length > IDEA_LIMITS.problemMax) {
    errors.problemStatement = `Problem must be at most ${IDEA_LIMITS.problemMax} characters`;
  }

  if (!idea.targetUsers) errors.targetUsers = 'Target users is required';
  else if (idea.targetUsers.length < IDEA_LIMITS.targetUsersMin) {
    errors.targetUsers = `Target users must be at least ${IDEA_LIMITS.targetUsersMin} characters`;
  } else if (idea.targetUsers.length > IDEA_LIMITS.targetUsersMax) {
    errors.targetUsers = `Target users must be at most ${IDEA_LIMITS.targetUsersMax} characters`;
  }

  if (!idea.proposedSolution) errors.proposedSolution = 'Proposed solution is required';
  else if (idea.proposedSolution.length < IDEA_LIMITS.solutionMin) {
    errors.proposedSolution = `Proposed solution must be at least ${IDEA_LIMITS.solutionMin} characters`;
  } else if (idea.proposedSolution.length > IDEA_LIMITS.solutionMax) {
    errors.proposedSolution = `Proposed solution must be at most ${IDEA_LIMITS.solutionMax} characters`;
  }

  return errors;
}
