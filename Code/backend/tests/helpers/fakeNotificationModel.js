import { createQuery, matchFilter } from './matchFilter.js';

export function createFakeNotificationModel() {
  const notifications = [];
  let sequence = 0;

  function build(data) {
    sequence += 1;
    const id = sequence.toString(16).padStart(24, '0');
    const createdAt = new Date(Date.UTC(2026, 0, 1) + sequence * 1000);
    return {
      _id: id,
      id,
      projectId: null,
      link: null,
      readAt: null,
      createdAt,
      updatedAt: createdAt,
      ...data
    };
  }

  function applyUpdate(doc, update) {
    for (const [key, value] of Object.entries(update.$set ?? {})) doc[key] = value;
  }

  return {
    notifications,

    async create(data) {
      const doc = build(data);
      notifications.push(doc);
      return doc;
    },

    async insertMany(items) {
      const docs = items.map(build);
      notifications.push(...docs);
      return docs;
    },

    find(filter = {}) {
      return createQuery(notifications.filter((doc) => matchFilter(doc, filter)));
    },

    async findOne(filter = {}) {
      return notifications.find((doc) => matchFilter(doc, filter)) ?? null;
    },

    async countDocuments(filter = {}) {
      return notifications.filter((doc) => matchFilter(doc, filter)).length;
    },

    async updateOne(filter, update) {
      const doc = notifications.find((item) => matchFilter(item, filter));
      if (!doc) return { matchedCount: 0, modifiedCount: 0 };
      applyUpdate(doc, update);
      return { matchedCount: 1, modifiedCount: 1 };
    },

    async updateMany(filter, update) {
      const docs = notifications.filter((item) => matchFilter(item, filter));
      for (const doc of docs) applyUpdate(doc, update);
      return { matchedCount: docs.length, modifiedCount: docs.length };
    }
  };
}
