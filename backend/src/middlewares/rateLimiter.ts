import { Request, Response, NextFunction } from 'express';
import { extractClientIp, logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

interface RateLimitRecord {
  timestamps: number[];
}

interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message?: string;
  name?: string;
  logSecurityAudit?: boolean;
  keyGenerator?: (req: Request) => string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    max,
    message = 'Too many requests. Please slow down and try again shortly.',
    name = 'rate_limiter',
    logSecurityAudit = false,
    keyGenerator,
  } = options;

  const hits = new Map<string, RateLimitRecord>();

  // Background cleanup every 2 minutes
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits.entries()) {
      const validTimestamps = record.timestamps.filter((ts) => now - ts < windowMs);
      if (validTimestamps.length === 0) {
        hits.delete(key);
      } else {
        record.timestamps = validTimestamps;
      }
    }
  }, 120000);

  // Unref so cleanup interval doesn't hold process open during tests or shutdown
  cleanupInterval.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = extractClientIp(req);
    const key = keyGenerator ? `${name}:${keyGenerator(req)}` : `${name}:${ip}`;
    const now = Date.now();

    let record = hits.get(key);
    if (!record) {
      record = { timestamps: [] };
      hits.set(key, record);
    }

    // Filter out timestamps outside window
    record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);

    const currentHits = record.timestamps.length;
    const remaining = Math.max(0, max - currentHits);
    const resetTimeSeconds = Math.ceil(
      (record.timestamps.length > 0 ? record.timestamps[0] + windowMs - now : windowMs) / 1000
    );

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', resetTimeSeconds);

    if (currentHits >= max) {
      res.setHeader('Retry-After', resetTimeSeconds);
      logger.warn(`AUTH_REFUSED reason=RATE_LIMITED limiter=${name}`);
      logger.warn(`Rate limit exceeded [${name}] for IP ${ip} on ${req.method} ${req.originalUrl}`);

      if (logSecurityAudit) {
        logAuditEvent({
          req,
          action: 'SECURITY_RATE_LIMIT_EXCEEDED',
          category: 'security',
          severity: 'warning',
          resourceType: 'API_GATEWAY',
          resourceId: req.originalUrl,
          description: `Rate limit threshold exceeded (${currentHits}/${max} reqs) on ${req.method} ${req.originalUrl}`,
          details: { ip, method: req.method, path: req.originalUrl, limiter: name },
        });
      }

      res.status(429).json({
        success: false,
        message,
        errorCode: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: resetTimeSeconds,
      });
      return;
    }

    record.timestamps.push(now);
    next();
  };
}

// Strict limiter for authentication & credential endpoints (login, register)
export const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 attempts per minute
  name: 'auth_strict',
  message: 'Too many authentication attempts from this IP. Please wait 1 minute before trying again.',
  logSecurityAudit: true,
});

// Per email + IP limiter for login brute-force protection
export const emailIpAuthRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  name: 'auth_email_ip',
  message: 'Too many login attempts. Please try again later.',
  logSecurityAudit: true,
  keyGenerator: (req: Request) => {
    const ip = extractClientIp(req);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'unknown';
    return `${email}:${ip}`;
  },
});

// General API protection against denial-of-service
export const apiGlobalRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 300, // 300 req/min
  name: 'api_global',
  message: 'API rate threshold reached. Please throttle requests.',
  logSecurityAudit: false,
});
