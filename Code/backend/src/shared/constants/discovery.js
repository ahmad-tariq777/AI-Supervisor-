export const DISCOVERY_PATH = Object.freeze({
  AI_DISCOVERY: 'ai_discovery',
  EXISTING_IDEA: 'existing_idea'
});

export const DISCOVERY_PATH_VALUES = Object.freeze(Object.values(DISCOVERY_PATH));

export const DISCOVERY_ROLE = Object.freeze({
  ASSISTANT: 'assistant',
  STUDENT: 'student'
});

export const DISCOVERY_ROLE_VALUES = Object.freeze(Object.values(DISCOVERY_ROLE));

export const DISCOVERY_FIELD = Object.freeze({
  DOMAIN: 'domain',
  INTERESTS: 'interests',
  SKILLS: 'skills',
  TARGET_USERS: 'targetUsers',
  REGION: 'region',
  BUDGET: 'budget',
  RESOURCES: 'resources',
  CONSTRAINTS: 'constraints'
});

export const DISCOVERY_FIELD_VALUES = Object.freeze(Object.values(DISCOVERY_FIELD));

export const TEXT_FIELDS = Object.freeze([
  DISCOVERY_FIELD.DOMAIN,
  DISCOVERY_FIELD.REGION,
  DISCOVERY_FIELD.BUDGET
]);

export const LIST_FIELDS = Object.freeze([
  DISCOVERY_FIELD.INTERESTS,
  DISCOVERY_FIELD.SKILLS,
  DISCOVERY_FIELD.TARGET_USERS,
  DISCOVERY_FIELD.RESOURCES,
  DISCOVERY_FIELD.CONSTRAINTS
]);

export const REQUIRED_FIELDS = Object.freeze([
  DISCOVERY_FIELD.DOMAIN,
  DISCOVERY_FIELD.SKILLS,
  DISCOVERY_FIELD.TARGET_USERS,
  DISCOVERY_FIELD.BUDGET
]);

export const OPTIONAL_FIELDS = Object.freeze(
  DISCOVERY_FIELD_VALUES.filter((field) => !REQUIRED_FIELDS.includes(field))
);

export const ASK_ORDER = Object.freeze([
  ...DISCOVERY_FIELD_VALUES.filter((field) => REQUIRED_FIELDS.includes(field)),
  ...OPTIONAL_FIELDS
]);

export const DISCOVERY_LIMITS = Object.freeze({
  textMax: Object.freeze({
    [DISCOVERY_FIELD.DOMAIN]: 100,
    [DISCOVERY_FIELD.REGION]: 100,
    [DISCOVERY_FIELD.BUDGET]: 200
  }),
  listItemMax: 80,
  listMaxItems: 15,
  messageMax: 1500,
  maxMessages: 80,
  contextMessages: 10
});

export const PLACEHOLDER_VALUES = Object.freeze([
  'n/a',
  'na',
  'unknown',
  'not provided',
  'not specified',
  'none specified',
  'null',
  'undefined',
  'tbd',
  'string',
  'array',
  '-',
  '--',
  '...',
  '?'
]);

export const FIELD_QUESTIONS = Object.freeze({
  [DISCOVERY_FIELD.DOMAIN]:
    'Which area would you like your project to be in? For example healthcare, education, finance, agriculture or transport.',
  [DISCOVERY_FIELD.INTERESTS]: 'What topics or activities are you personally interested in?',
  [DISCOVERY_FIELD.SKILLS]:
    'What technical skills and experience do you have, such as programming languages, frameworks or tools?',
  [DISCOVERY_FIELD.TARGET_USERS]:
    'Who should the project help? Describe the people or group who would use it.',
  [DISCOVERY_FIELD.REGION]: 'Which country or region is the project meant for?',
  [DISCOVERY_FIELD.BUDGET]:
    'What budget do you have for the project? A rough amount, or "none", is fine.',
  [DISCOVERY_FIELD.RESOURCES]: 'What hardware, software or other resources can you use?',
  [DISCOVERY_FIELD.CONSTRAINTS]:
    'Do you have any preferences or constraints, such as technologies to use or avoid?'
});

export const OPENING_GREETING =
  'Hi! I will ask a few short questions to understand what kind of project suits you.';

export const WRAP_UP_MESSAGE =
  'Thanks, I have what I need. Please review your profile and confirm it so I can research project ideas for you.';
