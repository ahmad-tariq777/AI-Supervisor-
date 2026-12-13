import {
  ASK_ORDER,
  DISCOVERY_FIELD_VALUES,
  DISCOVERY_LIMITS,
  FIELD_QUESTIONS,
  LIST_FIELDS,
  OPENING_GREETING,
  OPTIONAL_FIELDS,
  PLACEHOLDER_VALUES,
  REQUIRED_FIELDS,
  TEXT_FIELDS,
  WRAP_UP_MESSAGE
} from '../../shared/constants/discovery.js';

const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}]+/gu;
const LIST_SEPARATORS = /[,;\n]+/;
const PLACEHOLDERS = new Set(PLACEHOLDER_VALUES);

export function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const text = value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();
  if (text.length === 0 || PLACEHOLDERS.has(text.toLowerCase())) return '';
  return text.slice(0, maxLength).trim();
}

export function cleanList(value, { itemMax = DISCOVERY_LIMITS.listItemMax, maxItems = DISCOVERY_LIMITS.listMaxItems } = {}) {
  let items = [];
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(LIST_SEPARATORS);

  const seen = new Set();
  const cleaned = [];
  for (const item of items) {
    const text = cleanText(item, itemMax);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(text);
    if (cleaned.length >= maxItems) break;
  }
  return cleaned;
}

export function emptyProfile() {
  const profile = {};
  for (const field of DISCOVERY_FIELD_VALUES) profile[field] = LIST_FIELDS.includes(field) ? [] : '';
  return profile;
}

export function normalizeProfile(raw = {}) {
  const profile = emptyProfile();
  for (const field of TEXT_FIELDS) {
    profile[field] = cleanText(raw?.[field], DISCOVERY_LIMITS.textMax[field]);
  }
  for (const field of LIST_FIELDS) {
    profile[field] = cleanList(raw?.[field]);
  }
  return profile;
}

export function isFieldFilled(profile, field) {
  const value = profile?.[field];
  if (LIST_FIELDS.includes(field)) return cleanList(value).length > 0;
  return cleanText(value, DISCOVERY_LIMITS.textMax[field] ?? 200).length > 0;
}

export function findMissingFields(profile, skippedFields = []) {
  const skipped = new Set(skippedFields.filter((field) => OPTIONAL_FIELDS.includes(field)));
  return ASK_ORDER.filter((field) => !isFieldFilled(profile, field) && !skipped.has(field));
}

export function checkProfile(profile, skippedFields = []) {
  const missingFields = findMissingFields(profile, skippedFields);
  const missingRequired = missingFields.filter((field) => REQUIRED_FIELDS.includes(field));
  return {
    missingFields,
    missingRequired,
    readyForResearch: missingRequired.length === 0,
    complete: missingFields.length === 0
  };
}

export function mergeProfile(current, update, { currentSkips = [], requestedSkips = [] } = {}) {
  const base = normalizeProfile(current);
  const incoming = normalizeProfile(update);
  const merged = emptyProfile();

  for (const field of TEXT_FIELDS) {
    merged[field] = incoming[field] || base[field];
  }
  for (const field of LIST_FIELDS) {
    merged[field] = cleanList([...base[field], ...incoming[field]]);
  }

  const skipped = new Set(
    [...currentSkips, ...requestedSkips].filter((field) => OPTIONAL_FIELDS.includes(field))
  );
  for (const field of [...skipped]) {
    if (isFieldFilled(merged, field)) skipped.delete(field);
  }

  return { profile: merged, skippedFields: ASK_ORDER.filter((field) => skipped.has(field)) };
}

export function questionFor(missingFields) {
  const next = missingFields?.[0];
  return next ? FIELD_QUESTIONS[next] : WRAP_UP_MESSAGE;
}

export function openingMessage(profile = emptyProfile(), skippedFields = []) {
  const [first] = findMissingFields(profile, skippedFields);
  return {
    content: first ? `${OPENING_GREETING} ${FIELD_QUESTIONS[first]}` : WRAP_UP_MESSAGE,
    field: first ?? null
  };
}
