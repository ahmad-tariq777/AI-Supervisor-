import { apiRequest } from '../../../shared/api/apiClient.js';

const projectBase = (projectId) => `/projects/${encodeURIComponent(projectId)}`;

export async function getDiscovery(projectId, signal) {
  const data = await apiRequest(`${projectBase(projectId)}/discovery/profile`, { signal });
  return data.discovery;
}

export async function startPath(projectId, path) {
  const data = await apiRequest(`${projectBase(projectId)}/discovery/start`, {
    method: 'POST',
    body: { path }
  });
  return data.discovery;
}

export function sendMessage(projectId, content) {
  return apiRequest(`${projectBase(projectId)}/discovery/messages`, {
    method: 'POST',
    body: { content }
  });
}

export async function updateProfile(projectId, profile, confirm) {
  const data = await apiRequest(`${projectBase(projectId)}/discovery/profile`, {
    method: 'PUT',
    body: { ...profile, confirm: Boolean(confirm) }
  });
  return data.discovery;
}

export function listIdeas(projectId, signal) {
  return apiRequest(`${projectBase(projectId)}/ideas`, { signal });
}

export function submitIdea(projectId, idea) {
  return apiRequest(`${projectBase(projectId)}/ideas`, {
    method: 'POST',
    body: idea
  });
}
