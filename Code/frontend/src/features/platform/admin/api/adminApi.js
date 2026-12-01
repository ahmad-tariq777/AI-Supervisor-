import { apiRequest } from '../../../../shared/api/apiClient.js';

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

function withRange({ from, to, ...rest } = {}) {
  return {
    ...rest,
    from: from ? `${from}T00:00:00.000Z` : undefined,
    to: to ? `${to}T23:59:59.999Z` : undefined
  };
}

const enc = encodeURIComponent;

export function listUsers({ page = 1, limit = 20, search, role, isActive } = {}, signal) {
  return apiRequest(`/users${toQuery({ page, limit, search, role, isActive })}`, { signal });
}

export async function setUserStatus(userId, { isActive, reason }) {
  const body = { isActive };
  if (reason) body.reason = reason;
  const data = await apiRequest(`/users/${enc(userId)}/status`, { method: 'PATCH', body });
  return data.user;
}

export function changeUserRole(userId, { role, reason }) {
  const body = { role };
  if (reason) body.reason = reason;
  return apiRequest(`/users/${enc(userId)}/role`, { method: 'PATCH', body });
}

export async function getAiConfig(signal) {
  const data = await apiRequest('/admin/ai-config', { signal });
  return data.config;
}

export function updateAiConfig(patch) {
  return apiRequest('/admin/ai-config', { method: 'PUT', body: patch });
}

export async function getAiStatus({ probe = false, windowHours = 24 } = {}, signal) {
  const query = toQuery({ probe: probe ? 'true' : 'false', windowHours });
  const data = await apiRequest(`/admin/ai-status${query}`, { signal });
  return data.status;
}

export async function getStats({ windowDays = 30 } = {}, signal) {
  const data = await apiRequest(`/admin/stats${toQuery({ windowDays })}`, { signal });
  return data.stats;
}

export async function getHealth(signal) {
  const data = await apiRequest('/admin/health', { signal });
  return data.health;
}

export function listAiLogs({ page = 1, limit = 25, taskType, outcome, from, to } = {}, signal) {
  const query = toQuery(withRange({ page, limit, taskType, outcome, from, to }));
  return apiRequest(`/admin/logs${query}`, { signal });
}

export async function getSettings(signal) {
  const data = await apiRequest('/admin/settings', { signal });
  return data.settings;
}

export function updateSettings(patch) {
  return apiRequest('/admin/settings', { method: 'PUT', body: patch });
}

export function listAudit(
  { page = 1, limit = 25, actorId, actorRole, action, outcome, from, to } = {},
  signal
) {
  const query = toQuery(withRange({ page, limit, actorId, actorRole, action, outcome, from, to }));
  return apiRequest(`/admin/audit${query}`, { signal });
}

export function listRoleChanges(
  { page = 1, limit = 25, category, targetId, actorId, from, to } = {},
  signal
) {
  const query = toQuery(withRange({ page, limit, category, targetId, actorId, from, to }));
  return apiRequest(`/admin/role-changes${query}`, { signal });
}

export function listOversightProjects({ page = 1, limit = 15, stage, mode, search } = {}, signal) {
  return apiRequest(
    `/admin/oversight/projects${toQuery({ page, limit, stage, mode, search })}`,
    { signal }
  );
}

export async function getOversightProject(projectId, signal) {
  const data = await apiRequest(`/admin/oversight/projects/${enc(projectId)}`, { signal });
  return data.project;
}

export function listOversightTeams({ page = 1, limit = 15 } = {}, signal) {
  return apiRequest(`/admin/oversight/teams${toQuery({ page, limit })}`, { signal });
}
