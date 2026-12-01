import { matchFilter } from './matchFilter.js';

export function createFakeSingletonModel() {
  let doc = null;
  let sequence = 0;

  return {
    get doc() {
      return doc;
    },

    seed(data) {
      sequence += 1;
      doc = {
        _id: `cfg-${sequence}`,
        id: `cfg-${sequence}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...structuredClone(data)
      };
      return doc;
    },

    async findOne(filter = {}) {
      return doc && matchFilter(doc, filter) ? structuredClone(doc) : null;
    },

    async findOneAndUpdate(filter, update, options = {}) {
      if (!doc) {
        if (!options.upsert) return null;
        this.seed({ key: filter.key });
      }
      for (const [key, value] of Object.entries(update.$set ?? {})) {
        doc[key] = structuredClone(value);
      }
      doc.updatedAt = new Date();
      return structuredClone(doc);
    }
  };
}
