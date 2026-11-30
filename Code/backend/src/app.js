import express from 'express';
import { env } from './config/env.js';
import { requestId } from './middleware/requestId.js';
import { requestBodyParser, securityMiddleware } from './middleware/security.js';
import { globalRateLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import apiRouter from './routes/index.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(securityMiddleware);
  app.use(globalRateLimiter);
  app.use(requestBodyParser);
  app.use('/api/v1', apiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
