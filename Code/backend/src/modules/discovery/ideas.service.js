import { AppError } from '../../shared/errors/AppError.js';
import { IDEA_CRITERIA, IDEA_SOURCE } from '../../shared/constants/ideas.js';
import { PROJECT_STAGE } from '../../shared/constants/statuses.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { Project } from '../projects/project.model.js';
import { Idea } from './idea.model.js';

const idOf = (doc) => String(doc.id ?? doc._id);
const idOrNull = (value) => (value ? String(value) : null);

const SUBMITTED_FIELDS = ['title', 'problemStatement', 'targetUsers', 'proposedSolution'];

export function publicIdea(doc) {
  const scores = {};
  for (const criterion of IDEA_CRITERIA) scores[criterion] = doc.scores?.[criterion] ?? null;
  return {
    id: idOf(doc),
    projectId: String(doc.projectId),
    source: doc.source,
    rank: doc.rank ?? null,
    scores,
    title: doc.title,
    problemStatement: doc.problemStatement,
    targetUsers: doc.targetUsers,
    proposedSolution: doc.proposedSolution,
    existingAlternatives: doc.existingAlternatives ?? '',
    innovationAndUniqueness: doc.innovationAndUniqueness ?? '',
    requiredTechnologies: [...(doc.requiredTechnologies ?? [])],
    requiredResources: [...(doc.requiredResources ?? [])],
    feasibilityAnalysis: doc.feasibilityAnalysis ?? '',
    expectedOutcomes: doc.expectedOutcomes ?? '',
    risksAndChallenges: doc.risksAndChallenges ?? '',
    references: (doc.references ?? []).map((reference) => ({
      title: reference.title,
      url: reference.url ?? '',
      year: reference.year ?? null,
      retrievedAt: reference.retrievedAt ?? null
    })),
    isSelected: Boolean(doc.isSelected),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

export function createIdeasService({ ideaModel, projectModel, log = defaultLogger }) {
  function assertDiscoveryStage(project) {
    if (project.stage !== PROJECT_STAGE.IDEA_DISCOVERY) {
      throw AppError.conflict('Ideas can only be submitted while the project is in the Idea Discovery stage');
    }
  }

  async function submitIdea(actor, project, input) {
    assertDiscoveryStage(project);
    const projectId = idOf(project);

    const fields = {};
    for (const field of SUBMITTED_FIELDS) fields[field] = input[field];

    const previous = await ideaModel.findOne({ projectId, source: IDEA_SOURCE.STUDENT });

    const idea = await ideaModel.findOneAndUpdate(
      { projectId, source: IDEA_SOURCE.STUDENT },
      { $set: { ...fields, submittedBy: actor.id, isSelected: true } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    await ideaModel.updateMany(
      { projectId, _id: { $ne: idOf(idea) }, isSelected: true },
      { $set: { isSelected: false } }
    );

    const updatedProject = await projectModel.findOneAndUpdate(
      { _id: projectId, stage: PROJECT_STAGE.IDEA_DISCOVERY },
      { $set: { selectedIdeaId: idOf(idea) } },
      { new: true }
    );
    if (!updatedProject) {
      throw AppError.conflict('The project is no longer in the Idea Discovery stage');
    }

    log.info('ideas.submitted', { projectId, ideaId: idOf(idea), replaced: Boolean(previous) });
    return { idea: publicIdea(idea), created: !previous };
  }

  async function listIdeas(project) {
    const ideas = await ideaModel.find({ projectId: idOf(project) }).sort({ createdAt: 1, _id: 1 });
    return {
      ideas: ideas.map(publicIdea),
      selectedIdeaId: idOrNull(project.selectedIdeaId)
    };
  }

  return { submitIdea, listIdeas };
}

export const ideasService = createIdeasService({ ideaModel: Idea, projectModel: Project });
