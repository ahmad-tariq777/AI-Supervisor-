import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { notificationsService } from './notifications.service.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const result = await notificationsService.list(req.user.id, req.query);
  res.status(200).json(result);
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  const unreadCount = await notificationsService.unreadCount(req.user.id);
  res.status(200).json({ unreadCount });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await notificationsService.markRead(req.user.id, req.params.id);
  res.status(200).json({ notification });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await notificationsService.markAllRead(req.user.id);
  res.status(200).json(result);
});
