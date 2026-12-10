import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/auth.js';
import { Organisation } from '../models/Organisation.js';
import { isPlatformRole } from '../config/roles.js';
import { checkUserSessionValidity } from '../utils/orgMembers.js';
import { logger } from '../utils/logger.js';

export async function authenticateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Access denied. Missing or invalid Authorization header.',
      errorCode: 'UNAUTHORIZED',
    });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const payload = verifyAccessToken(token);

    if (!isPlatformRole(payload.role) && payload.organisationId) {
      const org = await Organisation.findById(payload.organisationId).select('status').lean();
      if (!org || org.status === 'suspended') {
        res.status(403).json({
          success: false,
          message: 'Organisation is suspended or unavailable.',
          errorCode: 'ORGANISATION_SUSPENDED',
        });
        return;
      }
    }

    const sessionCheck = await checkUserSessionValidity(payload.userId, (payload as any).iat);
    if (!sessionCheck.valid) {
      res.status(sessionCheck.errorCode === 'ACCOUNT_INACTIVE' ? 403 : 401).json({
        success: false,
        message: sessionCheck.reason || 'Session is no longer valid.',
        errorCode: sessionCheck.errorCode || 'TOKEN_EXPIRED_OR_INVALID',
      });
      return;
    }

    req.user = payload;
    req.organisationId = payload.organisationId ?? undefined;
    next();
  } catch (error) {
    logger.warn(`JWT verification failed: ${(error as Error).message}`);
    res.status(401).json({
      success: false,
      message: 'Invalid or expired access token.',
      errorCode: 'TOKEN_EXPIRED_OR_INVALID',
    });
  }
}
