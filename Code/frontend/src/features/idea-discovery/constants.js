export const DISCOVERY_PATH = Object.freeze({
  AI: 'ai_discovery',
  EXISTING: 'existing_idea'
});

export const IDEA_DISCOVERY_STAGE = 'Idea Discovery';

export const PROFILE_LIMITS = Object.freeze({
  domain: 100,
  region: 100,
  budget: 200,
  listItem: 80,
  listItems: 15,
  message: 1500
});

export const IDEA_LIMITS = Object.freeze({
  titleMin: 3,
  titleMax: 150,
  problemMin: 10,
  problemMax: 2000,
  targetUsersMin: 3,
  targetUsersMax: 500,
  solutionMin: 10,
  solutionMax: 2000
});

export const REQUIRED_FIELDS = Object.freeze(['domain', 'skills', 'targetUsers', 'budget']);

export const PROFILE_FIELDS = Object.freeze([
  {
    key: 'domain',
    kind: 'text',
    label: 'Project domain',
    summary: 'Domain',
    hint: 'The area your project should be in, for example healthcare, education or agriculture.',
    required: true,
    max: PROFILE_LIMITS.domain
  },
  {
    key: 'interests',
    kind: 'list',
    label: 'Personal interests',
    summary: 'Interests',
    hint: 'Topics or activities you enjoy. Separate several with commas.',
    required: false
  },
  {
    key: 'skills',
    kind: 'list',
    label: 'Technical skills and experience',
    summary: 'Skills',
    hint: 'Languages, frameworks and tools you can use.',
    required: true
  },
  {
    key: 'targetUsers',
    kind: 'list',
    label: 'Target users',
    summary: 'Target users',
    hint: 'The people or groups the project should help.',
    required: true
  },
  {
    key: 'region',
    kind: 'text',
    label: 'Target region',
    summary: 'Region',
    hint: 'The country or region the project is meant for.',
    required: false,
    max: PROFILE_LIMITS.region
  },
  {
    key: 'budget',
    kind: 'text',
    label: 'Available budget',
    summary: 'Budget',
    hint: 'A rough amount, or "none".',
    required: true,
    max: PROFILE_LIMITS.budget
  },
  {
    key: 'resources',
    kind: 'list',
    label: 'Available resources',
    summary: 'Resources',
    hint: 'Hardware, software or other resources you can use.',
    required: false
  },
  {
    key: 'constraints',
    kind: 'list',
    label: 'Preferences and constraints',
    summary: 'Preferences',
    hint: 'Technologies to use or avoid, deadlines or other limits.',
    required: false
  }
]);

export function discoveryPaths(projectId) {
  const base = `/projects/${projectId}`;
  return {
    project: base,
    start: `${base}/discovery`,
    chat: `${base}/discovery/chat`,
    profile: `${base}/discovery/profile`,
    idea: `${base}/discovery/idea`
  };
}
