import { AppError } from '../shared/errors/AppError.js';
import { ErrorCodes } from '../shared/errors/errorCodes.js';
import { logger } from '../shared/utils/logger.js';

const GENERIC_MESSAGE = 'Something went wrong';
const MAX_VALIDATION_DETAILS = 20;

const isClientStatus = (value) => Number.isInteger(value) && value >= 400 && value < 500;

function mongooseValidationDetails(err) {
  return Object.values(err.errors ?? {})
    .slice(0, MAX_VALIDATION_DETAILS)
    .map((issue) => ({
      source: 'body',
      field: String(issue?.path ?? ''),
      message: String(issue?.message ?? 'Value is not valid')
    }));
}

export function normalizeError(err) {
  if (err instanceof AppError) return err;

  if (err?.type === 'entity.parse.failed') {
    return new AppError(ErrorCodes.VALIDATION_ERROR, 'Request body is not valid JSON', {
      cause: err
    });
  }
  if (err?.type === 'entity.too.large') {
    return new AppError(ErrorCodes.PAYLOAD_TOO_LARGE, 'Request body is too large', {
      cause: err
    });
  }
  if (typeof err?.type === 'string' && isClientStatus(err.status)) {
    return new AppError(ErrorCodes.VALIDATION_ERROR, 'The request body could not be read', {
      cause: err
    });
  }

  if (err?.name === 'ValidationError' && err.errors) {
    return new AppError(ErrorCodes.VALIDATION_ERROR, 'The request is not valid', {
      details: mongooseValidationDetails(err),
      cause: err
    });
  }
  if (err?.name === 'CastError') {
    return new AppError(ErrorCodes.NOT_FOUND, 'Resource not found', { cause: err });
  }
  if (err?.code === 11000) {
    return new AppError(ErrorCodes.CONFLICT, 'This record already exists', { cause: err });
  }

  return new AppError(ErrorCodes.INTERNAL_ERROR, GENERIC_MESSAGE, { cause: err });
}

export function notFoundHandler(req, res, next) {
  next(new AppError(ErrorCodes.NOT_FOUND, `Route ${req.method} ${req.path} was not found`));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const log = req.log ?? logger;
  const appError = normalizeError(err);
  const serverFault = appError.status >= 500;
  const path = req.originalUrl?.split('?')[0];

  if (serverFault) {
    log.error('request.failed', {
      err: err instanceof Error ? err : appError,
      code: appError.code,
      status: appError.status,
      method: req.method,
      path
    });
  } else {
    log.warn('request.rejected', {
      code: appError.code,
      status: appError.status,
      method: req.method,
      path
    });
  }

  res.setHeader('Cache-Control', 'no-store');

  return res.status(appError.status).json({
    error: {
      code: appError.code,
      message:
        appError.code === ErrorCodes.INTERNAL_ERROR ? GENERIC_MESSAGE : appError.message,
      details: serverFault ? undefined : appError.details,
      requestId: req.id
    }
  });
}
