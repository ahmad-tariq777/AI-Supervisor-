import { createQuery, matchFilter } from './matchFilter.js';

export function createFakeAuditModel() {
  const entries = [];
  let sequence = 0;

  return {
    entries,
    failNextWrite: false,

    async create(data) {
      if (this.failNextWrite) {
        this.failNextWrite = false;
        throw new Error('write refused');
      }
      sequence += 1;
      const id = sequence.toString(16).padStart(24, '0');
      const doc = {
        _id: id,
        id,
        createdAt: new Date(Date.UTC(2026, 0, 1) + sequence * 1000),
        ...data
      };
      entries.push(doc);
      return doc;
    },

    find(filter = {}) {
      return createQuery(entries.filter((entry) => matchFilter(entry, filter)));
    },

    async countDocuments(filter = {}) {
      return entries.filter((entry) => matchFilter(entry, filter)).length;
    }
  };
}
