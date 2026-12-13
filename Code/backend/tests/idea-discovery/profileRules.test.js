import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkProfile,
  cleanList,
  cleanText,
  emptyProfile,
  findMissingFields,
  mergeProfile,
  normalizeProfile,
  openingMessage,
  questionFor
} from '../../src/modules/discovery/profileRules.js';
import {
  ASK_ORDER,
  DISCOVERY_FIELD_VALUES,
  FIELD_QUESTIONS,
  REQUIRED_FIELDS,
  WRAP_UP_MESSAGE
} from '../../src/shared/constants/discovery.js';

const filledRequired = () => ({
  ...emptyProfile(),
  domain: 'Healthcare',
  skills: ['Python'],
  targetUsers: ['Nurses'],
  budget: 'none'
});

test('an empty profile is missing every field, required fields first', () => {
  const missing = findMissingFields(emptyProfile());
  assert.deepEqual(missing, ['domain', 'skills', 'targetUsers', 'budget', 'interests', 'region', 'resources', 'constraints']);
  assert.deepEqual(missing, ASK_ORDER);
  assert.deepEqual(new Set(missing), new Set(DISCOVERY_FIELD_VALUES));
});

test('the required fields are domain, users, skills and budget', () => {
  assert.deepEqual([...REQUIRED_FIELDS].sort(), ['budget', 'domain', 'skills', 'targetUsers']);
});

test('a filled field leaves the missing list', () => {
  const profile = { ...emptyProfile(), domain: 'Education', skills: ['React'] };
  assert.deepEqual(findMissingFields(profile).slice(0, 2), ['targetUsers', 'budget']);
});

test('placeholder values never count as an answer', () => {
  for (const value of ['n/a', 'N/A', 'unknown', 'null', 'undefined', 'string', '  ', '-', 'Not specified']) {
    assert.equal(cleanText(value, 100), '', value);
  }
  const profile = { ...emptyProfile(), domain: 'unknown', skills: ['n/a', ''], budget: 'null' };
  assert.deepEqual(findMissingFields(profile).slice(0, 4), ['domain', 'skills', 'targetUsers', 'budget']);
});

test('"none" is a valid budget answer and a zero budget counts', () => {
  assert.equal(cleanText('none', 200), 'none');
  assert.equal(cleanText('0', 200), '0');
  assert.equal(findMissingFields({ ...emptyProfile(), budget: 'none' }).includes('budget'), false);
});

test('single-letter skills such as R and C are kept', () => {
  assert.deepEqual(cleanList(['R', 'C', 'r']), ['R', 'C']);
});

test('text is cleaned of control characters and extra spaces and is length-capped', () => {
  assert.equal(cleanText('  smart \u0000 farming\n\n ', 100), 'smart farming');
  assert.equal(cleanText('x'.repeat(500), 100).length, 100);
  assert.equal(cleanText(42, 100), '');
  assert.equal(cleanText(null, 100), '');
});

test('lists accept arrays or comma separated text, drop duplicates and cap the size', () => {
  assert.deepEqual(cleanList('Python, python; Java\nGo'), ['Python', 'Java', 'Go']);
  assert.deepEqual(cleanList(['a1', 'A1', ' b2 ', 7, null]), ['a1', 'b2']);
  assert.equal(cleanList(Array.from({ length: 40 }, (_, i) => `skill ${i}`)).length, 15);
  assert.deepEqual(cleanList({ not: 'a list' }), []);
});

test('normalizeProfile returns every field and ignores unknown ones', () => {
  const profile = normalizeProfile({ domain: ' Health ', skills: 'Python, SQL', extra: 'x', password: 'p' });
  assert.deepEqual(Object.keys(profile).sort(), [...DISCOVERY_FIELD_VALUES].sort());
  assert.equal(profile.domain, 'Health');
  assert.deepEqual(profile.skills, ['Python', 'SQL']);
  assert.equal('extra' in profile, false);
});

test('checkProfile reports readiness only when all required fields are filled', () => {
  const partial = checkProfile({ ...emptyProfile(), domain: 'Health' });
  assert.equal(partial.readyForResearch, false);
  assert.deepEqual(partial.missingRequired, ['skills', 'targetUsers', 'budget']);
  assert.equal(partial.complete, false);

  const ready = checkProfile(filledRequired());
  assert.equal(ready.readyForResearch, true);
  assert.deepEqual(ready.missingRequired, []);
  assert.equal(ready.complete, false);
  assert.deepEqual(ready.missingFields, ['interests', 'region', 'resources', 'constraints']);
});

test('skipped optional fields stop counting as missing and make the profile complete', () => {
  const skipped = ['interests', 'region', 'resources', 'constraints'];
  const check = checkProfile(filledRequired(), skipped);
  assert.equal(check.complete, true);
  assert.deepEqual(check.missingFields, []);
});

test('required fields cannot be skipped', () => {
  const missing = findMissingFields(emptyProfile(), ['domain', 'skills', 'budget', 'region']);
  assert.deepEqual(missing.slice(0, 3), ['domain', 'skills', 'targetUsers']);
  assert.equal(missing.includes('region'), false);
});

test('merging keeps stored values the model left empty and replaces corrected text', () => {
  const current = { ...emptyProfile(), domain: 'Health', skills: ['Python'] };
  const update = { ...emptyProfile(), domain: 'Education', targetUsers: ['Teachers'] };
  const { profile } = mergeProfile(current, update);
  assert.equal(profile.domain, 'Education');
  assert.deepEqual(profile.skills, ['Python']);
  assert.deepEqual(profile.targetUsers, ['Teachers']);

  const dropped = mergeProfile(current, { ...emptyProfile(), domain: '' }).profile;
  assert.equal(dropped.domain, 'Health');
});

test('merging unions list values without duplicates', () => {
  const current = { ...emptyProfile(), skills: ['Python', 'SQL'] };
  const { profile } = mergeProfile(current, { skills: ['sql', 'React'] });
  assert.deepEqual(profile.skills, ['Python', 'SQL', 'React']);
});

test('merging records skips for optional fields only and drops skips once answered', () => {
  const first = mergeProfile(emptyProfile(), emptyProfile(), {
    requestedSkips: ['region', 'domain', 'interests']
  });
  assert.deepEqual(first.skippedFields, ['interests', 'region']);

  const second = mergeProfile(
    { ...emptyProfile() },
    { ...emptyProfile(), region: 'Pakistan' },
    { currentSkips: first.skippedFields }
  );
  assert.deepEqual(second.skippedFields, ['interests']);
});

test('merging ignores junk from the model', () => {
  const { profile } = mergeProfile(emptyProfile(), { domain: 'unknown', skills: 'array', budget: 5 });
  assert.deepEqual(profile, emptyProfile());
});

test('the next question comes from the first missing field, or a wrap-up when none is left', () => {
  assert.equal(questionFor(['skills', 'budget']), FIELD_QUESTIONS.skills);
  assert.equal(questionFor([]), WRAP_UP_MESSAGE);
  for (const field of DISCOVERY_FIELD_VALUES) assert.ok(FIELD_QUESTIONS[field].endsWith('?') || FIELD_QUESTIONS[field].endsWith('.'));
});

test('the opening message greets and asks for the first missing field', () => {
  const opening = openingMessage();
  assert.equal(opening.field, 'domain');
  assert.ok(opening.content.includes(FIELD_QUESTIONS.domain));
  assert.equal(openingMessage(filledRequired(), ['interests', 'region', 'resources', 'constraints']).field, null);
});
