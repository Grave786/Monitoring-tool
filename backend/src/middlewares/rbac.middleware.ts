import { Request, Response, NextFunction } from 'express';
import { UserRole } from '../models/User.js';
import { logger } from '../utils/logger.js';

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required before checking permissions.',
        errorCode: 'UNAUTHENTICATED',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      logger.warn(`RBAC Forbidden: User ${req.user.userId} with role '${req.user.role}' attempted to access restricted endpoint ${req.method} ${req.originalUrl}`);
      res.status(403).json({
        success: false,
        message: `Forbidden. Your role '${req.user.role}' lacks sufficient privileges. Required: [${allowedRoles.join(', ')}]`,
        errorCode: 'INSUFFICIENT_PERMISSIONS',
      });
      return;
    }

    next();
  };
}
