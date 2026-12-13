export const IDEA_SOURCE = Object.freeze({
  AI: 'ai',
  STUDENT: 'student'
});

export const IDEA_SOURCE_VALUES = Object.freeze(Object.values(IDEA_SOURCE));

export const IDEA_CRITERIA = Object.freeze([
  'interestRelevance',
  'technicalFeasibility',
  'resourceAvailability',
  'innovationPotential',
  'realWorldUsefulness',
  'estimatedComplexity'
]);

export const IDEA_LIMITS = Object.freeze({
  titleMin: 3,
  titleMax: 150,
  problemMin: 10,
  problemMax: 2000,
  targetUsersMin: 3,
  targetUsersMax: 500,
  solutionMin: 10,
  solutionMax: 2000,
  longTextMax: 2000,
  listItemMax: 100,
  listMaxItems: 20,
  referenceTitleMax: 300,
  referenceUrlMax: 2000
});
