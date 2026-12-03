import express, { type Request, type Response, type Router } from 'express';
import type { SightlineDb } from './db.ts';

const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_MAX_ATTEMPTS = 15;

interface RateBucket {
  count: number;
  resetAt: number;
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+([a-fA-F0-9]{64})$/.exec(header.trim());
  return match ? match[1] : null;
}

export function createAuthRouter(db: SightlineDb): Router {
  const router = express.Router();
  const rateLimits = new Map<string, RateBucket>();

  const checkRateLimit = (req: Request, res: Response): boolean => {
    const now = Date.now();
    // Periodically clean expired buckets so map stays bounded
    if (rateLimits.size > 500) {
      for (const [k, b] of rateLimits) {
        if (now >= b.resetAt) rateLimits.delete(k);
      }
    }
    const key = getClientKey(req);
    const existing = rateLimits.get(key);
    if (!existing || now >= existing.resetAt) {
      rateLimits.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (existing.count >= RATE_MAX_ATTEMPTS) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Too many authentication attempts. Try again in ${retrySec}s.`,
      });
      return false;
    }
    existing.count += 1;
    return true;
  };

  // Prevent caching of any auth responses
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = db.registerUser(body.username, body.callsign, body.password);
    if (!result.ok || !result.user || !result.token) {
      res.status(400).json({ error: result.error || 'Registration failed.' });
      return;
    }
    res.status(201).json({ user: result.user, token: result.token });
  });

  router.post('/login', (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = db.loginUser(body.username, body.password);
    if (!result.ok || !result.user || !result.token) {
      res.status(401).json({ error: result.error || 'Invalid username or password.' });
      return;
    }
    res.status(200).json({ user: result.user, token: result.token });
  });

  router.post('/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      db.revokeSessionToken(token);
    }
    res.status(200).json({ ok: true });
  });

  router.get('/me', (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const user = db.getUserBySessionToken(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    res.status(200).json({ user });
  });

  router.patch('/callsign', (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const user = db.getUserBySessionToken(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const updated = db.updateCallsign(user.id, body.callsign);
    if (!updated.ok || !updated.user) {
      res.status(400).json({ error: updated.error || 'Could not update callsign.' });
      return;
    }
    res.status(200).json({ user: updated.user });
  });

  return router;
}
