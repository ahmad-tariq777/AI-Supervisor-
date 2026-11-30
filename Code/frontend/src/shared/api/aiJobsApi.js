import { apiRequest } from './apiClient.js';

export function getAiJob(jobId, signal) {
  return apiRequest(`/ai-jobs/${encodeURIComponent(jobId)}`, { signal });
}
