export function mergeItems(current, rawInput, { maxItems, maxLength }) {
  const additions = rawInput
    .split(',')
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const next = [...current];
  const seen = new Set(next.map((item) => item.toLowerCase()));
  for (const item of additions) {
    if (item.length > maxLength) {
      return { items: current, error: `Each entry must be at most ${maxLength} characters` };
    }
    if (seen.has(item.toLowerCase())) continue;
    if (next.length >= maxItems) {
      return { items: current, error: `You can add at most ${maxItems} entries` };
    }
    seen.add(item.toLowerCase());
    next.push(item);
  }
  return { items: next, error: '' };
}

export function sameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
