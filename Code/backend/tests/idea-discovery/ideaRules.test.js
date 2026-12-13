import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLine, cleanParagraph } from '../../src/modules/discovery/ideaRules.js';
import { submitIdeaSchema, updateProfileSchema } from '../../src/modules/discovery/discovery.validators.js';
import { fullProfile, ideaInput } from '../helpers/discoverySetup.js';

const messagesOf = (result) => result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);

test('cleanLine collapses whitespace and removes control characters', () => {
  assert.equal(cleanLine('  Smart \t  Campus\n\u0007Helper  '), 'Smart Campus Helper');
  assert.equal(cleanLine(42), 42);
});

test('cleanParagraph keeps line breaks but removes control characters and extra blank lines', () => {
  const cleaned = cleanParagraph('First line  \r\n\u0007Second\tline\n\n\n\n\nThird');
  assert.equal(cleaned, 'First line\nSecond line\n\nThird');
  assert.equal(cleanParagraph(null), null);
});

test('a complete idea passes validation and is cleaned', () => {
  const parsed = submitIdeaSchema.safeParse({ ...ideaInput, title: '  Ward   Round Assistant  ' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.title, 'Ward Round Assistant');
});

test('the idea needs a title, problem, target users and solution', () => {
  const result = submitIdeaSchema.safeParse({});
  assert.equal(result.success, false);
  const messages = messagesOf(result);
  assert.ok(messages.includes('title: Title is required'));
  assert.ok(messages.includes('problemStatement: Problem is required'));
  assert.ok(messages.includes('targetUsers: Target users is required'));
  assert.ok(messages.includes('proposedSolution: Proposed solution is required'));
});

test('idea fields have minimum and maximum lengths', () => {
  const short = submitIdeaSchema.safeParse({ title: 'ab', problemStatement: 'short', targetUsers: 'ab', proposedSolution: 'short' });
  assert.equal(short.success, false);
  assert.equal(short.error.issues.length, 4);

  const long = submitIdeaSchema.safeParse({
    ...ideaInput,
    title: 'x'.repeat(151),
    problemStatement: 'x'.repeat(2001),
    targetUsers: 'x'.repeat(501),
    proposedSolution: 'x'.repeat(2001)
  });
  assert.equal(long.success, false);
  assert.equal(long.error.issues.length, 4);
});

test('a title made only of control characters counts as empty', () => {
  const result = submitIdeaSchema.safeParse({ ...ideaInput, title: '\u0007\u0007\u0007\u0007' });
  assert.equal(result.success, false);
  assert.ok(messagesOf(result).includes('title: Title is required'));
});

test('idea fields must be text and unknown fields are rejected', () => {
  assert.equal(submitIdeaSchema.safeParse({ ...ideaInput, title: 12345 }).success, false);
  assert.equal(submitIdeaSchema.safeParse({ ...ideaInput, title: { $ne: 'x' } }).success, false);
  assert.equal(submitIdeaSchema.safeParse({ ...ideaInput, isSelected: true }).success, false);
  assert.equal(submitIdeaSchema.safeParse({ ...ideaInput, source: 'ai' }).success, false);
});

test('a full profile passes and confirm defaults to false', () => {
  const { confirm, ...profile } = fullProfile;
  const parsed = updateProfileSchema.safeParse(profile);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.confirm, false);
});

test('every profile field is required, lists must be lists and text must be text', () => {
  assert.equal(updateProfileSchema.safeParse({}).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, skills: 'Python' }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, domain: ['Health'] }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, skills: [1, 2] }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, confirm: 'yes' }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, extra: true }).success, false);
});

test('profile limits are enforced', () => {
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, domain: 'x'.repeat(101) }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, budget: 'x'.repeat(201) }).success, false);
  assert.equal(updateProfileSchema.safeParse({ ...fullProfile, skills: ['x'.repeat(81)] }).success, false);
  assert.equal(
    updateProfileSchema.safeParse({ ...fullProfile, skills: Array.from({ length: 16 }, (_, i) => `s${i}`) }).success,
    false
  );
});
