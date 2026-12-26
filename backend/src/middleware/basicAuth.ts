import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Optional HTTP Basic Auth gate for hosted deployments.
 * Disabled automatically when BASIC_AUTH_PASS is unset (local dev).
 * Always allows /api/health (platform health checks) and /api/gmail/callback
 * (Google OAuth redirect validated by state parameter).
 */
export function basicAuth(req: Request, res: Response, next: NextFunction): void {
  if (!config.basicAuth.pass) {
    next();
    return;
  }

  if (req.path === '/api/health' || req.path === '/api/gmail/callback') {
    next();
    return;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="ColdMail"');
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  let decoded = '';
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch {
    res.setHeader('WWW-Authenticate', 'Basic realm="ColdMail"');
    res.status(401).json({ error: 'Invalid authorization header' });
    return;
  }

  const colonIdx = decoded.indexOf(':');
  if (colonIdx === -1) {
    res.setHeader('WWW-Authenticate', 'Basic realm="ColdMail"');
    res.status(401).json({ error: 'Invalid credentials format' });
    return;
  }

  const user = decoded.slice(0, colonIdx);
  const pass = decoded.slice(colonIdx + 1);
  const expectedUser = config.basicAuth.user || 'admin';

  if (safeEqual(user, expectedUser) && safeEqual(pass, config.basicAuth.pass)) {
    next();
    return;
  }

  res.setHeader('WWW-Authenticate', 'Basic realm="ColdMail"');
  res.status(401).json({ error: 'Invalid credentials' });
}
