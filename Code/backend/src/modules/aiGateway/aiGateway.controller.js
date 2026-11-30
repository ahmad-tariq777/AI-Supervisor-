import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { aiGatewayService } from './aiGateway.service.js';

export const getAiJob = asyncHandler(async (req, res) => {
  const job = await aiGatewayService.getJob(req.params.id, req.user);
  res.status(200).json({ job });
});
