import { AppError } from '../../shared/errors/AppError.js';
import { NOTIFICATION_TYPE_VALUES } from '../../shared/constants/notificationTypes.js';
import { Notification, INTERNAL_LINK_PATTERN } from './notification.model.js';

const TITLE_MAX_LENGTH = 150;
const MESSAGE_MAX_LENGTH = 500;
const LINK_MAX_LENGTH = 300;

const idOrNull = (value) => (value ? String(value) : null);

export function publicNotification(notification) {
  return {
    id: String(notification.id ?? notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link ?? null,
    projectId: idOrNull(notification.projectId),
    read: Boolean(notification.readAt),
    readAt: notification.readAt ?? null,
    createdAt: notification.createdAt
  };
}

function requireText(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`Notification ${field} is required`);
  }
  const text = value.trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function normalizeInput({ userId, type, title, message, projectId, link }) {
  if (!userId) throw new TypeError('Notification userId is required');
  if (!NOTIFICATION_TYPE_VALUES.includes(type)) {
    throw new TypeError(`Notification type must be one of: ${NOTIFICATION_TYPE_VALUES.join(', ')}`);
  }
  if (link != null && (link.length > LINK_MAX_LENGTH || !INTERNAL_LINK_PATTERN.test(link))) {
    throw new TypeError('Notification link must be a path inside the application');
  }

  return {
    userId,
    type,
    title: requireText(title, 'title', TITLE_MAX_LENGTH),
    message: requireText(message, 'message', MESSAGE_MAX_LENGTH),
    projectId: projectId ?? null,
    link: link ?? null,
    readAt: null
  };
}

export function createNotificationsService({ notificationModel, now = () => new Date() }) {
  async function create(input) {
    const notification = await notificationModel.create(normalizeInput(input));
    return publicNotification(notification);
  }

  async function createMany(inputs) {
    if (!Array.isArray(inputs) || inputs.length === 0) return [];
    const created = await notificationModel.insertMany(inputs.map(normalizeInput));
    return created.map(publicNotification);
  }

  async function unreadCount(userId) {
    return notificationModel.countDocuments({ userId, readAt: null });
  }

  async function list(userId, { page = 1, limit = 20, status = 'all' } = {}) {
    const filter = { userId, ...(status === 'unread' ? { readAt: null } : {}) };

    const [notifications, total, unread] = await Promise.all([
      notificationModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      notificationModel.countDocuments(filter),
      unreadCount(userId)
    ]);

    return {
      notifications: notifications.map(publicNotification),
      page,
      limit,
      total,
      unreadCount: unread
    };
  }

  async function markRead(userId, notificationId) {
    await notificationModel.updateOne(
      { _id: notificationId, userId, readAt: null },
      { $set: { readAt: now() } }
    );
    const notification = await notificationModel.findOne({ _id: notificationId, userId });
    if (!notification) throw AppError.notFound('Notification not found');
    return publicNotification(notification);
  }

  async function markAllRead(userId) {
    const result = await notificationModel.updateMany(
      { userId, readAt: null },
      { $set: { readAt: now() } }
    );
    return { updated: result?.modifiedCount ?? 0 };
  }

  return { create, createMany, list, unreadCount, markRead, markAllRead };
}

export const notificationsService = createNotificationsService({ notificationModel: Notification });
