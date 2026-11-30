import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from '../config/env.js';

const isProduction = env.NODE_ENV === 'production';

const ALLOWED_ORIGIN = new URL(env.FRONTEND_ORIGIN).origin;

const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"]
    }
  },
  hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'no-referrer' },
  frameguard: { action: 'deny' }
});

const corsPolicy = cors({
  origin: ALLOWED_ORIGIN,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  exposedHeaders: [
    'X-Request-Id',
    'Retry-After',
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset'
  ],
  maxAge: 600
});

function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export const securityMiddleware = [securityHeaders, corsPolicy, noStore];

export const requestBodyParser = express.json({ limit: env.BODY_LIMIT, strict: true });
