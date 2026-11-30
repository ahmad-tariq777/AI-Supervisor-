import { env } from '../../config/env.js';

export const REDACTED = '[REDACTED]';

const MAX_DEPTH = 12;
const MIN_KNOWN_SECRET_LENGTH = 8;

const KEYWORDS =
  'password|passwd|passphrase|pwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|authorization';

const SENSITIVE_KEY = new RegExp(
  `${KEYWORDS}|cookie|credential|service[-_]?key`,
  'i'
);

const VALUE = '(?:"[^"\\n]*"|\'[^\'\\n]*\'|[^\\s"\',;&}\\]]+)';

const ASSIGNMENT = new RegExp(
  `((?:^|[^\\w])["']?[\\w.-]*?(?:${KEYWORDS})["']?\\s*[:=]\\s*)${VALUE}`,
  'gim'
);

const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s:/@]+:[^\s@/]+@/gi;

const TEXT_RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, REDACTED],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, REDACTED],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, REDACTED],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, REDACTED],
  [/\bglpat-[A-Za-z0-9_-]{20,}/g, REDACTED],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, REDACTED],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g, REDACTED],
  [/\bAIza[0-9A-Za-z_-]{35}/g, REDACTED],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, REDACTED],
  [URL_CREDENTIALS, `$1${REDACTED}@`],
  [/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, `$1${REDACTED}`],
  [ASSIGNMENT, `$1${REDACTED}`]
];

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const isUnsafeKey = (key) => key === '__proto__' || key.startsWith('$') || key.includes('.');

export function createSecretFilter({ knownSecrets = [] } = {}) {
  const literals = [...new Set(knownSecrets.filter((item) => typeof item === 'string'))]
    .filter((item) => item.length >= MIN_KNOWN_SECRET_LENGTH)
    .sort((a, b) => b.length - a.length)
    .map((item) => new RegExp(escapeRegExp(item), 'g'));

  function redactText(text, state = { count: 0 }) {
    let output = text;
    for (const pattern of literals) {
      output = output.replace(pattern, () => {
        state.count += 1;
        return REDACTED;
      });
    }
    for (const [pattern, replacement] of TEXT_RULES) {
      output = output.replace(pattern, (...args) => {
        state.count += 1;
        return replacement.replace(/\$(\d)/g, (_, index) => args[Number(index)] ?? '');
      });
    }
    return output;
  }

  function walk(value, key, depth, state) {
    if (value === null || value === undefined) return value;

    const sensitiveKey = key !== null && SENSITIVE_KEY.test(key);
    const kind = typeof value;

    if (kind === 'number' || kind === 'boolean') return value;
    if (kind === 'function' || kind === 'symbol' || kind === 'bigint') return undefined;

    if (sensitiveKey) {
      state.count += 1;
      return REDACTED;
    }

    if (kind === 'string') return redactText(value, state);
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (Buffer.isBuffer(value)) return undefined;
    if (depth >= MAX_DEPTH) return '[TRUNCATED]';

    if (Array.isArray(value)) {
      return value
        .map((item) => walk(item, null, depth + 1, state))
        .filter((item) => item !== undefined);
    }

    if (typeof value.toJSON === 'function') {
      return walk(value.toJSON(), key, depth + 1, state);
    }

    const out = {};
    for (const [childKey, child] of Object.entries(value)) {
      if (isUnsafeKey(childKey)) continue;
      const cleaned = walk(child, childKey, depth + 1, state);
      if (cleaned !== undefined) out[childKey] = cleaned;
    }
    return out;
  }

  function filter(value) {
    const state = { count: 0 };
    const cleaned = walk(value, null, 0, state);
    return { value: cleaned === undefined ? null : cleaned, redactions: state.count };
  }

  function containsSecret(value) {
    return filter(value).redactions > 0;
  }

  return { filter, redactText: (text) => redactText(String(text)), containsSecret };
}

export const secretFilter = createSecretFilter({
  knownSecrets: [env.JWT_SECRET, env.JWT_REFRESH_SECRET, env.AI_SERVICE_KEY, env.GITHUB_TOKEN]
});

export const filterSecrets = (value) => secretFilter.filter(value).value;
