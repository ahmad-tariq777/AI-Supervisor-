import { createQuery, matchFilter } from './matchFilter.js';

const clone = (value) => (value === undefined ? undefined : structuredClone(value));

export function createFakeIdeaModel() {
  const docs = [];
  let sequence = 0;

  function build(data) {
    sequence += 1;
    const id = (0xe00000 + sequence).toString(16).padStart(24, '0');
    const now = new Date(Date.UTC(2026, 0, 1) + sequence * 1000);
    return {
      _id: id,
      id,
      submittedBy: null,
      jobId: null,
      rank: null,
      scores: {},
      existingAlternatives: '',
      innovationAndUniqueness: '',
      requiredTechnologies: [],
      requiredResources: [],
      feasibilityAnalysis: '',
      expectedOutcomes: '',
      risksAndChallenges: '',
      references: [],
      isSelected: false,
      createdAt: now,
      updatedAt: now,
      ...clone(data)
    };
  }

  function equalityFields(filter) {
    const fields = {};
    for (const [key, value] of Object.entries(filter)) {
      if (value === null || typeof value !== 'object') fields[key] = value;
    }
    return fields;
  }

  function apply(doc, update) {
    for (const [key, value] of Object.entries(update.$set ?? {})) doc[key] = clone(value);
    doc.updatedAt = new Date();
  }

  return {
    docs,

    async create(data) {
      const doc = build(data);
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

    async findOneAndUpdate(filter, update, options = {}) {
      let doc = docs.find((item) => matchFilter(item, filter));
      if (!doc) {
        if (!options.upsert) return null;
        doc = build(equalityFields(filter));
        docs.push(doc);
      }
      apply(doc, update);
      return clone(doc);
    },

    async updateMany(filter, update) {
      const matched = docs.filter((item) => matchFilter(item, filter));
      for (const doc of matched) apply(doc, update);
      return { matchedCount: matched.length, modifiedCount: matched.length };
    }
  };
}
