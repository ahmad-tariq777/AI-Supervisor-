import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { DISCOVERY_PATH } from '../../src/shared/constants/discovery.js';
import { emptyProfileUpdate, fullProfile, setupDiscovery, student } from '../helpers/discoverySetup.js';

const { confirm, ...baseProfile } = fullProfile;
const edit = (overrides = {}) => ({ ...baseProfile, confirm: false, ...overrides });

const startAi = (ctx) => ctx.discovery.startPath(ctx.project, DISCOVERY_PATH.AI_DISCOVERY);

const chatReply = (profile, overrides = {}) => ({
  message: 'Thanks. What next?',
  askedField: 'region',
  profile: { ...emptyProfileUpdate, ...profile },
  skippedFields: [],
  ...overrides
});

test('the student can replace every field of the profile', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit());

  assert.equal(discovery.profile.domain, 'Health');
  assert.deepEqual(discovery.profile.skills, ['Python']);
  assert.deepEqual(discovery.profile.targetUsers, ['Nurses']);
  assert.equal(discovery.profile.budget, 'none');
  assert.equal(discovery.profile.region, 'Pakistan');
  assert.equal(discovery.readyForResearch, true);
  assert.equal(discovery.complete, true);
  assert.equal(discovery.confirmedAt, null);
});

test('values can be removed, which merging chat answers never does', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  await ctx.discovery.updateProfile(ctx.project, edit({ skills: ['Python', 'React'] }));
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit({ skills: ['React'] }));
  assert.deepEqual(discovery.profile.skills, ['React']);
});

test('values are cleaned: placeholders dropped, duplicates removed, whitespace collapsed', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(
    ctx.project,
    edit({ domain: '  Health   care ', skills: ['Python', 'python', 'n/a', '  ', 'React'], region: 'unknown' })
  );
  assert.equal(discovery.profile.domain, 'Health care');
  assert.deepEqual(discovery.profile.skills, ['Python', 'React']);
  assert.equal(discovery.profile.region, '');
});

test('secrets typed into the profile are removed before storing', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(
    ctx.project,
    edit({ resources: ['api key: sk-abcdefghijklmnopqrstuvwxyz0123456789'] })
  );
  assert.equal(JSON.stringify(discovery.profile).includes('abcdefghijklmnopqrstuvwxyz'), false);
});

test('optional fields left empty in a review count as skipped, so the chat does not ask again', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(
    ctx.project,
    edit({ interests: [], region: '', resources: [], constraints: [] })
  );
  assert.deepEqual(discovery.skippedFields, ['interests', 'region', 'resources', 'constraints']);
  assert.deepEqual(discovery.missingFields, []);
  assert.equal(discovery.complete, true);
});

test('a filled optional field is not skipped', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit({ interests: [], region: 'Punjab', resources: [], constraints: [] }));
  assert.deepEqual(discovery.skippedFields, ['interests', 'resources', 'constraints']);
});

test('a draft with missing required fields can be saved but not confirmed', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);

  const draft = await ctx.discovery.updateProfile(ctx.project, edit({ skills: [], budget: '' }));
  assert.equal(draft.readyForResearch, false);
  assert.deepEqual(draft.missingRequired, ['skills', 'budget']);
  assert.equal(draft.confirmedAt, null);

  await assert.rejects(
    ctx.discovery.updateProfile(ctx.project, edit({ skills: [], budget: '', confirm: true })),
    (err) =>
      err.code === ErrorCodes.VALIDATION_ERROR &&
      err.details.map((detail) => detail.field).join() === 'skills,budget' &&
      err.details.every((detail) => detail.source === 'body')
  );
  const stored = await ctx.discovery.getDiscovery(ctx.project);
  assert.equal(stored.confirmedAt, null);
});

test('confirming stores the time of confirmation', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit({ confirm: true }));
  assert.ok(discovery.confirmedAt instanceof Date);
  assert.equal(discovery.readyForResearch, true);
});

test('saving the same profile again keeps the confirmation', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const confirmed = await ctx.discovery.updateProfile(ctx.project, edit({ confirm: true }));
  const again = await ctx.discovery.updateProfile(ctx.project, edit());
  assert.deepEqual(again.confirmedAt, confirmed.confirmedAt);
});

test('changing a confirmed profile removes the confirmation until it is confirmed again', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  await ctx.discovery.updateProfile(ctx.project, edit({ confirm: true }));
  const changed = await ctx.discovery.updateProfile(ctx.project, edit({ budget: '500 USD' }));
  assert.equal(changed.confirmedAt, null);
  const reconfirmed = await ctx.discovery.updateProfile(ctx.project, edit({ budget: '500 USD', confirm: true }));
  assert.ok(reconfirmed.confirmedAt instanceof Date);
});

test('the AI changing a confirmed profile removes the confirmation, an unchanged result keeps it', async () => {
  const ctx = await setupDiscovery({
    replies: [chatReply({ skills: ['Python'] }), chatReply({ skills: ['Rust'] })]
  });
  await startAi(ctx);
  await ctx.discovery.updateProfile(ctx.project, edit({ confirm: true }));

  await ctx.discovery.sendMessage(student, ctx.project, 'I also know Python');
  await ctx.gateway.whenIdle();
  assert.ok((await ctx.discovery.getDiscovery(ctx.project)).confirmedAt instanceof Date);

  await ctx.discovery.sendMessage(student, ctx.project, 'And Rust');
  await ctx.gateway.whenIdle();
  const after = await ctx.discovery.getDiscovery(ctx.project);
  assert.deepEqual(after.profile.skills, ['Python', 'Rust']);
  assert.equal(after.confirmedAt, null);
});

test('the profile cannot be edited before discovery starts', async () => {
  const ctx = await setupDiscovery();
  await assert.rejects(
    ctx.discovery.updateProfile(ctx.project, edit()),
    (err) => err.code === ErrorCodes.NOT_FOUND
  );
});

test('the profile cannot be edited on the existing-idea path', async () => {
  const ctx = await setupDiscovery();
  await ctx.discovery.startPath(ctx.project, DISCOVERY_PATH.EXISTING_IDEA);
  await assert.rejects(
    ctx.discovery.updateProfile(ctx.project, edit()),
    (err) => err.code === ErrorCodes.CONFLICT
  );
});

test('the profile cannot be edited outside the Idea Discovery stage', async () => {
  const ctx = await setupDiscovery();
  await startAi(ctx);
  const moved = { ...ctx.project, stage: 'Execution' };
  await assert.rejects(ctx.discovery.updateProfile(moved, edit()), (err) => err.code === ErrorCodes.CONFLICT);
});

test('the profile cannot be edited while the AI is still answering', async () => {
  const ctx = await setupDiscovery({ replies: [chatReply({ domain: 'Health' })] });
  await startAi(ctx);
  await ctx.discovery.sendMessage(student, ctx.project, 'health');
  await assert.rejects(
    ctx.discovery.updateProfile(ctx.project, edit()),
    (err) => err.code === ErrorCodes.CONFLICT
  );
  await ctx.gateway.whenIdle();
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit());
  assert.equal(discovery.profile.skills[0], 'Python');
});

test('a failed AI job does not block editing the profile', async () => {
  const ctx = await setupDiscovery({ aiEnabled: true, replies: [new Error('boom')] });
  await startAi(ctx);
  await ctx.discovery.sendMessage(student, ctx.project, 'health');
  await ctx.gateway.whenIdle();
  const discovery = await ctx.discovery.updateProfile(ctx.project, edit());
  assert.equal(discovery.profile.domain, 'Health');
});
