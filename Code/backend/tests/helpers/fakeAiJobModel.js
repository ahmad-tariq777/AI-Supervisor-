import { createQuery, matchFilter } from './matchFilter.js';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createFakeAiJobModel() {
  const jobs = [];
  let sequence = 0;

  function build(data) {
    sequence += 1;
    const id = (0xa00000 + sequence).toString(16).padStart(24, '0');
    const createdAt = new Date(Date.UTC(2026, 0, 1) + sequence * 1000);
    return {
      _id: id,
      id,
      attempts: 0,
      maxAttempts: 2,
      requestId: null,
      result: null,
      resultRef: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      nextAttemptAt: null,
      createdAt,
      updatedAt: createdAt,
      ...clone(data)
    };
  }

  function apply(doc, update) {
    for (const [key, value] of Object.entries(update.$set ?? {})) doc[key] = clone(value);
    for (const [key, value] of Object.entries(update.$inc ?? {})) doc[key] = (doc[key] ?? 0) + value;
    doc.updatedAt = new Date();
  }

  return {
    jobs,

    async create(data) {
      const doc = build(data);
      jobs.push(doc);
      return clone(doc);
    },

    async findById(id) {
      const doc = jobs.find((job) => job._id === String(id));
      return doc ? clone(doc) : null;
    },

    find(filter = {}) {
      return createQuery(jobs.filter((job) => matchFilter(job, filter)).map(clone));
    },

    async countDocuments(filter = {}) {
      return jobs.filter((job) => matchFilter(job, filter)).length;
    },

    async findOneAndUpdate(filter, update) {
      const doc = jobs.find((job) => matchFilter(job, filter));
      if (!doc) return null;
      apply(doc, update);
      return clone(doc);
    }
  };
}
