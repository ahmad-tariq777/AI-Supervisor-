import { apiRequest } from '../../../../shared/api/apiClient.js';

export function listNotifications({ page = 1, limit = 20, status = 'all' } = {}, signal) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit), status });
  return apiRequest(`/notifications?${params.toString()}`, { signal });
}

export function getUnreadCount(signal) {
  return apiRequest('/notifications/unread-count', { signal });
}

export async function markRead(notificationId) {
  const data = await apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH'
  });
  return data.notification;
}

export function markAllRead() {
  return apiRequest('/notifications/read-all', { method: 'PATCH' });
}
