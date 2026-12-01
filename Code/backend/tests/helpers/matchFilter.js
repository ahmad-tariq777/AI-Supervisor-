function collect(doc, path) {
  let values = [doc];
  for (const part of path.split('.')) {
    values = values
      .flatMap((value) => (value === null || value === undefined ? [] : [value[part]]))
      .flatMap((value) => (Array.isArray(value) ? value : [value]));
  }
  return values.filter((value) => value !== undefined && value !== null);
}

const comparable = (value) => (value instanceof Date ? value.getTime() : value);

function compare(a, b) {
  const x = comparable(a);
  const y = comparable(b);
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

function matchesOperator(values, operator, operand) {
  switch (operator) {
    case '$in': {
      const wanted = operand.map(String);
      return values.some((value) => wanted.includes(String(value)));
    }
    case '$gte':
      return values.some((value) => compare(value, operand) >= 0);
    case '$lte':
      return values.some((value) => compare(value, operand) <= 0);
    case '$ne':
      return values.every((value) => String(value) !== String(operand));
    default:
      throw new Error(`Unsupported operator ${operator}`);
  }
}

function matchesCondition(values, condition) {
  if (condition === null) return values.length === 0;
  if (condition instanceof RegExp) {
    return values.some((value) => typeof value === 'string' && condition.test(value));
  }
  if (typeof condition === 'object' && !(condition instanceof Date)) {
    return Object.entries(condition).every(([operator, operand]) =>
      matchesOperator(values, operator, operand)
    );
  }
  return values.some((value) => String(value) === String(condition));
}

export function matchFilter(doc, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === '$or') return condition.some((branch) => matchFilter(doc, branch));
    return matchesCondition(collect(doc, key), condition);
  });
}

export function createQuery(items) {
  let list = [...items];
  const query = {
    sort(spec) {
      const entries = Object.entries(spec);
      list.sort((a, b) => {
        for (const [key, direction] of entries) {
          if (a[key] > b[key]) return direction;
          if (a[key] < b[key]) return -direction;
        }
        return 0;
      });
      return query;
    },
    skip(count) {
      list = list.slice(count);
      return query;
    },
    limit(count) {
      list = list.slice(0, count);
      return query;
    },
    select() {
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve(list).then(resolve, reject);
    }
  };
  return query;
}
