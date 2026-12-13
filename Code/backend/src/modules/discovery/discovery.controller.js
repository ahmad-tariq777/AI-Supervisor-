import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { setAuditContext } from '../../middleware/auditLogger.js';
import { discoveryService } from './discovery.service.js';
import { ideasService } from './ideas.service.js';

export const startDiscovery = asyncHandler(async (req, res) => {
  const { discovery, created } = await discoveryService.startPath(req.project, req.body.path);
  req.log.info('discovery.path_chosen', { projectId: discovery.projectId, path: discovery.path });
  res.status(created ? 201 : 200).json({ discovery });
});

export const getDiscovery = asyncHandler(async (req, res) => {
  const discovery = await discoveryService.getDiscovery(req.project);
  res.status(200).json({ discovery });
});

export const sendMessage = asyncHandler(async (req, res) => {
  const { job, discovery } = await discoveryService.sendMessage(req.user, req.project, req.body.content, {
    requestId: req.id
  });
  res.status(202).json({ job, discovery });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const discovery = await discoveryService.updateProfile(req.project, req.body);
  req.log.info('discovery.profile_saved', {
    projectId: discovery.projectId,
    confirmed: discovery.confirmedAt !== null
  });
  res.status(200).json({ discovery });
});

export const submitIdea = asyncHandler(async (req, res) => {
  const { idea, created } = await ideasService.submitIdea(req.user, req.project, req.body);
  setAuditContext(res, {
    targetType: 'idea',
    targetId: idea.id,
    metadata: { source: idea.source, replaced: !created }
  });
  res.status(created ? 201 : 200).json({ idea, selectedIdeaId: idea.id });
});

export const listIdeas = asyncHandler(async (req, res) => {
  const result = await ideasService.listIdeas(req.project);
  res.status(200).json(result);
});
