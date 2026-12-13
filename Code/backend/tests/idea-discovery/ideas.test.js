import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { IDEA_CRITERIA } from '../../src/shared/constants/ideas.js';
import { ideaInput, setupDiscovery, student } from '../helpers/discoverySetup.js';

test('submitting an idea saves it as student-submitted and selects it for the project', async () => {
  const ctx = await setupDiscovery();
  const { idea, created } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);

  assert.equal(created, true);
  assert.equal(idea.source, 'student');
  assert.equal(idea.isSelected, true);
  assert.equal(idea.projectId, ctx.project.id);
  assert.equal(idea.title, ideaInput.title);
  assert.equal(idea.problemStatement, ideaInput.problemStatement);
  assert.equal(idea.targetUsers, ideaInput.targetUsers);
  assert.equal(idea.proposedSolution, ideaInput.proposedSolution);
  assert.equal(idea.rank, null);
  assert.deepEqual(Object.keys(idea.scores), [...IDEA_CRITERIA]);
  assert.ok(Object.values(idea.scores).every((value) => value === null));
  assert.deepEqual(idea.references, []);

  const stored = await ctx.projectModel.findById(ctx.project.id);
  assert.equal(String(stored.selectedIdeaId), idea.id);
  assert.equal(stored.stage, 'Idea Discovery');
  assert.equal(ctx.ideaModel.docs[0].submittedBy, student.id);
});

test('the remaining idea fields stay empty for a submitted idea', async () => {
  const ctx = await setupDiscovery();
  const { idea } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);
  assert.equal(idea.existingAlternatives, '');
  assert.equal(idea.innovationAndUniqueness, '');
  assert.deepEqual(idea.requiredTechnologies, []);
  assert.deepEqual(idea.requiredResources, []);
  assert.equal(idea.feasibilityAnalysis, '');
  assert.equal(idea.expectedOutcomes, '');
  assert.equal(idea.risksAndChallenges, '');
});

test('submitting again updates the same idea instead of creating a second one', async () => {
  const ctx = await setupDiscovery();
  const first = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);
  const second = await ctx.ideas.submitIdea(student, ctx.project, {
    ...ideaInput,
    title: 'Ward Round Assistant v2'
  });

  assert.equal(second.created, false);
  assert.equal(second.idea.id, first.idea.id);
  assert.equal(second.idea.title, 'Ward Round Assistant v2');
  assert.equal(ctx.ideaModel.docs.length, 1);
});

test('submitting an own idea deselects an idea that was selected before', async () => {
  const ctx = await setupDiscovery();
  const recommended = await ctx.ideaModel.create({
    projectId: ctx.project.id,
    source: 'ai',
    rank: 1,
    title: 'Recommended idea',
    problemStatement: 'A problem that is long enough.',
    targetUsers: 'Students',
    proposedSolution: 'A solution that is long enough.',
    isSelected: true
  });
  ctx.projectModel.projects[0].selectedIdeaId = recommended.id;

  const { idea } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);

  const stored = await ctx.projectModel.findById(ctx.project.id);
  assert.equal(String(stored.selectedIdeaId), idea.id);
  const other = ctx.ideaModel.docs.find((doc) => doc.source === 'ai');
  assert.equal(other.isSelected, false);
  assert.equal(ctx.ideaModel.docs.filter((doc) => doc.isSelected).length, 1);
});

test('ideas of other projects are never touched', async () => {
  const ctx = await setupDiscovery();
  const otherProject = await ctx.projectModel.create({
    title: 'Other project',
    creatorId: 'user-2',
    mode: 'individual',
    stage: 'Idea Discovery'
  });
  await ctx.ideas.submitIdea({ id: 'user-2', role: 'student' }, otherProject, ideaInput);
  await ctx.ideas.submitIdea(student, ctx.project, { ...ideaInput, title: 'Different title' });

  assert.equal(ctx.ideaModel.docs.length, 2);
  assert.equal(ctx.ideaModel.docs.filter((doc) => doc.isSelected).length, 2);
  const list = await ctx.ideas.listIdeas(otherProject);
  assert.equal(list.ideas.length, 1);
  assert.equal(list.ideas[0].title, ideaInput.title);
});

test('an idea can only be submitted in the Idea Discovery stage', async () => {
  const ctx = await setupDiscovery({ projectOverrides: { stage: 'Analysis and Planning' } });
  await assert.rejects(
    ctx.ideas.submitIdea(student, ctx.project, ideaInput),
    (err) => err.code === ErrorCodes.CONFLICT
  );
  assert.equal(ctx.ideaModel.docs.length, 0);
});

test('submitting an idea does not need the discovery questionnaire or a conversation', async () => {
  const ctx = await setupDiscovery();
  assert.equal(ctx.profileModel.docs.length, 0);
  const { idea } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);
  assert.equal(idea.isSelected, true);
  assert.equal(ctx.calls.length, 0);
});

test('the list returns the ideas of the project and the selected idea id', async () => {
  const ctx = await setupDiscovery();
  const empty = await ctx.ideas.listIdeas(ctx.project);
  assert.deepEqual(empty, { ideas: [], selectedIdeaId: null });

  const { idea } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);
  const stored = await ctx.projectModel.findById(ctx.project.id);
  const list = await ctx.ideas.listIdeas(stored);
  assert.equal(list.ideas.length, 1);
  assert.equal(list.ideas[0].id, idea.id);
  assert.equal(list.selectedIdeaId, idea.id);
});

test('the public idea never exposes who submitted it or internal fields', async () => {
  const ctx = await setupDiscovery();
  const { idea } = await ctx.ideas.submitIdea(student, ctx.project, ideaInput);
  assert.equal('submittedBy' in idea, false);
  assert.equal('_id' in idea, false);
  assert.equal('jobId' in idea, false);
});

test('a project whose stage changed while submitting is reported as a conflict', async () => {
  const ctx = await setupDiscovery();
  const stale = { ...ctx.project };
  ctx.projectModel.projects[0].stage = 'Analysis and Planning';
  await assert.rejects(
    ctx.ideas.submitIdea(student, stale, ideaInput),
    (err) => err.code === ErrorCodes.CONFLICT
  );
});
