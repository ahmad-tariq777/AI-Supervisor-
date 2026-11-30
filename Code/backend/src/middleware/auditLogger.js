import { AUDIT_OUTCOME } from '../shared/constants/auditActions.js';
import { logger } from '../shared/utils/logger.js';
import { auditService as defaultAuditService } from '../modules/admin/audit.service.js';

export function setAuditContext(res, context) {
  res.locals.audit = { ...res.locals.audit, ...context };
}

function resolveSafely(resolve, req, res) {
  if (!resolve) return {};
  try {
    return resolve(req, res) ?? {};
  } catch (err) {
    (req.log ?? logger).warn('audit.resolve_failed', { err });
    return {};
  }
}

export function createAuditLogger({ auditService }) {
  return function auditLogger({ action, targetType = null, resolve, recordFailures = true } = {}) {
    if (typeof action !== 'string' || action.length === 0) {
      throw new TypeError('auditLogger needs an action');
    }

    return function recordAuditEntry(req, res, next) {
      res.once('finish', () => {
        const succeeded = res.statusCode < 400;
        if (!succeeded && !recordFailures) return;

        const context = res.locals?.audit ?? {};
        const resolved = resolveSafely(resolve, req, res);
        const actor = context.actor ?? req.user ?? null;
        const project = req.project;

        auditService.recordSafely({
          actorId: actor?.id ?? null,
          actorRole: actor?.role ?? null,
          action,
          targetType: context.targetType ?? resolved.targetType ?? targetType,
          targetId: context.targetId ?? resolved.targetId ?? req.params?.id ?? null,
          projectId: context.projectId ?? resolved.projectId ?? project?.id ?? project?._id ?? null,
          outcome: succeeded ? AUDIT_OUTCOME.SUCCESS : AUDIT_OUTCOME.FAILURE,
          statusCode: res.statusCode,
          requestId: req.id,
          ipAddress: req.ip,
          userAgent: req.get?.('user-agent'),
          metadata: { ...resolved.metadata, ...context.metadata }
        });
      });

      next();
    };
  };
}

export const auditLogger = createAuditLogger({ auditService: defaultAuditService });
