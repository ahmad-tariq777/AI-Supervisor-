import { ROLE_VALUES, ROLES } from '../../shared/constants/roles.js';
import {
  AI_JOB_STATUS_VALUES,
  PROJECT_MODE_VALUES,
  PROJECT_STAGE,
  PROJECT_STAGE_VALUES
} from '../../shared/constants/statuses.js';
import { AiInteractionLog, INTERACTION_OUTCOME } from '../aiGateway/aiInteractionLog.model.js';
import { AiJob } from '../aiGateway/aiJob.model.js';
import { Project } from '../projects/project.model.js';
import { Team } from '../teams/team.model.js';
import { User } from '../users/user.model.js';

export const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const INTERACTION_SAMPLE_LIMIT = 2000;

const round = (value, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const ratio = (part, whole) => (whole > 0 ? round(part / whole, 4) : null);

function percentile(sortedValues, fraction) {
  if (sortedValues.length === 0) return null;
  const index = Math.min(sortedValues.length - 1, Math.ceil(fraction * sortedValues.length) - 1);
  return round(sortedValues[Math.max(0, index)]);
}

async function countBy(values, countFor) {
  const counts = await Promise.all(values.map((value) => countFor(value)));
  return Object.fromEntries(values.map((value, index) => [value, counts[index]]));
}

export async function summarizeAiInteractions({ interactionLogModel, since, sampleLimit = INTERACTION_SAMPLE_LIMIT }) {
  const filter = { createdAt: { $gte: since } };

  const [total, succeeded, failed, sample] = await Promise.all([
    interactionLogModel.countDocuments(filter),
    interactionLogModel.countDocuments({ ...filter, outcome: INTERACTION_OUTCOME.SUCCEEDED }),
    interactionLogModel.countDocuments({ ...filter, outcome: INTERACTION_OUTCOME.FAILED }),
    interactionLogModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(sampleLimit)
  ]);

  const durations = sample
    .filter((entry) => entry.outcome === INTERACTION_OUTCOME.SUCCEEDED)
    .map((entry) => Number(entry.durationMs))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);

  const byTaskType = {};
  for (const entry of sample) {
    byTaskType[entry.taskType] = (byTaskType[entry.taskType] ?? 0) + 1;
  }

  return {
    total,
    succeeded,
    failed,
    failureRate: ratio(failed, total),
    averageDurationMs: durations.length
      ? round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : null,
    p95DurationMs: percentile(durations, 0.95),
    byTaskType,
    sampleSize: sample.length,
    sampleTruncated: total > sample.length,
    sample
  };
}

export function createStatsService({
  userModel,
  projectModel,
  teamModel,
  jobModel,
  interactionLogModel,
  now = () => new Date()
}) {
  async function collect({ windowDays = 30 } = {}) {
    const generatedAt = now();
    const since = new Date(generatedAt.getTime() - windowDays * DAY_MS);
    const inWindow = { createdAt: { $gte: since } };

    const [
      usersTotal,
      usersActive,
      usersNewInWindow,
      usersByRole,
      projectsTotal,
      projectsByStage,
      projectsByMode,
      projectsNewInWindow,
      teamsTotal,
      jobsTotal,
      jobsInWindow,
      jobsByStatus,
      interactions
    ] = await Promise.all([
      userModel.countDocuments({}),
      userModel.countDocuments({ isActive: true }),
      userModel.countDocuments(inWindow),
      countBy(ROLE_VALUES, (role) => userModel.countDocuments({ role })),
      projectModel.countDocuments({}),
      countBy(PROJECT_STAGE_VALUES, (stage) => projectModel.countDocuments({ stage })),
      countBy(PROJECT_MODE_VALUES, (mode) => projectModel.countDocuments({ mode })),
      projectModel.countDocuments(inWindow),
      teamModel.countDocuments({}),
      jobModel.countDocuments({}),
      jobModel.countDocuments(inWindow),
      countBy(AI_JOB_STATUS_VALUES, (status) => jobModel.countDocuments({ status })),
      summarizeAiInteractions({ interactionLogModel, since })
    ]);

    const completed = projectsByStage[PROJECT_STAGE.COMPLETED] ?? 0;
    const { sample: _sample, ...aiInteractions } = interactions;

    return {
      generatedAt: generatedAt.toISOString(),
      windowDays,
      users: {
        total: usersTotal,
        active: usersActive,
        inactive: usersTotal - usersActive,
        students: usersByRole[ROLES.STUDENT] ?? 0,
        byRole: usersByRole,
        newInWindow: usersNewInWindow
      },
      projects: {
        total: projectsTotal,
        active: projectsTotal - completed,
        completed,
        completionRate: ratio(completed, projectsTotal),
        byStage: projectsByStage,
        byMode: projectsByMode,
        newInWindow: projectsNewInWindow
      },
      teams: { total: teamsTotal },
      ai: {
        jobs: { total: jobsTotal, inWindow: jobsInWindow, byStatus: jobsByStatus },
        interactions: aiInteractions
      }
    };
  }

  return { collect };
}

export const statsService = createStatsService({
  userModel: User,
  projectModel: Project,
  teamModel: Team,
  jobModel: AiJob,
  interactionLogModel: AiInteractionLog
});
