import { createQuery, matchFilter } from './matchFilter.js';

const clone = (value) => (value === undefined ? undefined : structuredClone(value));

export function createFakeDiscoveryProfileModel() {
  const docs = [];
  let sequence = 0;

  function apply(doc, update) {
    for (const [key, value] of Object.entries(update.$set ?? {})) doc[key] = clone(value);
    for (const [key, value] of Object.entries(update.$push ?? {})) doc[key] = [...(doc[key] ?? []), clone(value)];
    for (const [key] of Object.entries(update.$pop ?? {})) doc[key] = (doc[key] ?? []).slice(0, -1);
    doc.updatedAt = new Date();
  }

  return {
    docs,

    async create(data) {
      sequence += 1;
      const id = (0xd00000 + sequence).toString(16).padStart(24, '0');
      const now = new Date(Date.UTC(2026, 0, 1) + sequence * 1000);
      const doc = {
        _id: id,
        id,
        domain: '',
        interests: [],
        skills: [],
        targetUsers: [],
        region: '',
        budget: '',
        resources: [],
        constraints: [],
        skippedFields: [],
        messages: [],
        activeTurnId: null,
        activeJobId: null,
        confirmedAt: null,
        createdAt: now,
        updatedAt: now,
        ...clone(data)
      };
      docs.push(doc);
      return clone(doc);
    },

    async findOne(filter = {}) {
      const doc = docs.find((item) => matchFilter(item, filter));
      return doc ? clone(doc) : null;
    },

    find(filter = {}) {
      return createQuery(docs.filter((item) => matchFilter(item, filter)).map(clone));
    },

    async findOneAndUpdate(filter, update) {
      const doc = docs.find((item) => matchFilter(item, filter));
      if (!doc) return null;
      apply(doc, update);
      return clone(doc);
    }
  };
}
