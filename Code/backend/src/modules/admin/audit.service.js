import { AUDIT_ACTION, AUDIT_OUTCOME } from '../../shared/constants/auditActions.js';
import { skipFor } from '../../shared/utils/pagination.js';
import { logger as defaultLogger } from '../../shared/utils/logger.js';
import { AuditLog } from './auditLog.model.js';

const SENSITIVE_KEY = /pass(word)?|token|secret|authorization|cookie|api[-_]?key|service[-_]?key|hash/i;
const MAX_DEPTH = 4;
const MAX_STRING_LENGTH = 500;
const MAX_ARRAY_LENGTH = 50;
const MAX_KEYS = 50;
const USER_AGENT_MAX_LENGTH = 300;

const isUnsafeKey = (key) => key.startsWith('$') || key.includes('.') || key === '__proto__';

export function sanitizeMetadata(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value !== 'object') return null;
  if (depth >= MAX_DEPTH) return '[TRUNCATED]';

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_LENGTH).map((item) => sanitizeMetadata(item, depth + 1));
  }

  const out = {};
  for (const key of Object.keys(value).slice(0, MAX_KEYS)) {
    if (isUnsafeKey(key)) continue;
    out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : sanitizeMetadata(value[key], depth + 1);
  }
  return out;
}

const textOrNull = (value, maxLength) => {
  if (typeof value !== 'string' || value.length === 0) return null;
  return value.length > maxLength ? value.slice(0, maxLength) : value;
};

const idOrNull = (value) => (value === null || value === undefined ? null : String(value));

export function createAuditService({ auditModel, log = defaultLogger }) {
  async function record(entry) {
    if (typeof entry?.action !== 'string' || entry.action.length === 0) {
      throw new TypeError('Audit entry needs an action');
    }

    const document = await auditModel.create({
      actorId: idOrNull(entry.actorId),
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      targetType: textOrNull(entry.targetType, 60),
      targetId: textOrNull(idOrNull(entry.targetId), 100),
      projectId: idOrNull(entry.projectId),
      outcome: entry.outcome === AUDIT_OUTCOME.FAILURE ? AUDIT_OUTCOME.FAILURE : AUDIT_OUTCOME.SUCCESS,
      statusCode: Number.isInteger(entry.statusCode) ? entry.statusCode : null,
      requestId: textOrNull(entry.requestId, 64),
      ipAddress: textOrNull(entry.ipAddress, 64),
      userAgent: textOrNull(entry.userAgent, USER_AGENT_MAX_LENGTH),
      metadata: sanitizeMetadata(entry.metadata ?? {}) ?? {}
    });
    return publicAuditEntry(document);
  }

  async function recordSafely(entry) {
    try {
      return await record(entry);
    } catch (err) {
      log.error('audit.write_failed', { err, action: entry?.action, requestId: entry?.requestId });
      return null;
    }
  }

  function buildFilter({
    actorId,
    actorRole,
    action,
    outcome,
    targetType,
    targetId,
    projectId,
    category,
    from,
    to
  }) {
    return {
      ...(actorId ? { actorId } : {}),
      ...(actorRole ? { actorRole } : {}),
      ...(action ? { action } : {}),
      ...(outcome ? { outcome } : {}),
      ...(targetType ? { targetType } : {}),
      ...(targetId ? { targetId } : {}),
      ...(projectId ? { projectId } : {}),
      ...(category ? { 'metadata.category': category } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } }
        : {})
    };
  }

  async function page(filter, { page: pageNumber, limit }) {
    const [entries, total] = await Promise.all([
      auditModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(pageNumber, limit))
        .limit(limit),
      auditModel.countDocuments(filter)
    ]);
    return { entries, total };
  }

  async function list({ page: pageNumber = 1, limit = 50, ...filters } = {}) {
    const { entries, total } = await page(buildFilter(filters), { page: pageNumber, limit });
    return { entries: entries.map(publicAuditEntry), page: pageNumber, limit, total };
  }

  async function listRoleChanges({ page: pageNumber = 1, limit = 50, ...filters } = {}) {
    const filter = {
      ...buildFilter({ ...filters, outcome: AUDIT_OUTCOME.SUCCESS }),
      action: AUDIT_ACTION.USER_ROLE_CHANGE
    };
    const { entries, total } = await page(filter, { page: pageNumber, limit });
    return { changes: entries.map(publicRoleChange), page: pageNumber, limit, total };
  }

  return { record, recordSafely, list, listRoleChanges };
}

export function publicAuditEntry(entry) {
  return {
    id: String(entry.id ?? entry._id),
    actorId: idOrNull(entry.actorId),
    actorRole: entry.actorRole ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    projectId: idOrNull(entry.projectId),
    outcome: entry.outcome,
    statusCode: entry.statusCode ?? null,
    requestId: entry.requestId ?? null,
    ipAddress: entry.ipAddress ?? null,
    metadata: entry.metadata ?? {},
    createdAt: entry.createdAt
  };
}

export function publicRoleChange(entry) {
  const metadata = entry.metadata ?? {};
  return {
    id: String(entry.id ?? entry._id),
    category: metadata.category ?? null,
    actorId: idOrNull(entry.actorId),
    actorRole: entry.actorRole ?? null,
    targetId: entry.targetId ?? null,
    previousRole: metadata.before?.role ?? null,
    newRole: metadata.after?.role ?? null,
    reason: metadata.reason ?? null,
    requestId: entry.requestId ?? null,
    createdAt: entry.createdAt
  };
}

export const auditService = createAuditService({ auditModel: AuditLog });
