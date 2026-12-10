import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { isPlatformRole } from '../config/roles.js';
import { logger } from '../utils/logger.js';

export function tenantGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.user && isPlatformRole(req.user.role)) {
    res.status(403).json({
      success: false,
      message: 'Use the platform portal',
      errorCode: 'USE_PLATFORM_PORTAL',
    });
    return;
  }

  const orgId = req.organisationId;

  if (!orgId || !mongoose.Types.ObjectId.isValid(orgId)) {
    logger.warn(`TenantGuard violation: missing or malformed organisationId on ${req.method} ${req.originalUrl}`);
    res.status(403).json({
      success: false,
      message: 'Tenant access boundary violation. Missing or invalid organisation context.',
      errorCode: 'TENANT_CONTEXT_MISSING',
    });
    return;
  }

  // Prevent tenant ID override from request bodies or query params
  if (req.body && req.body.organisationId && req.body.organisationId !== orgId) {
    logger.warn(`TenantGuard attempted cross-tenant override detected from user ${req.user?.userId}`);
    import('../utils/auditLogger.js').then(({ logAuditEvent }) => {
      logAuditEvent({
        req,
        action: 'SECURITY_TENANT_VIOLATION',
        category: 'security',
        severity: 'critical',
        resourceType: 'TenantBoundary',
        description: `Blocked cross-tenant data manipulation attempt. Target org ${req.body.organisationId} != scoped org ${orgId}`,
        details: { attemptedOrgId: req.body.organisationId, scopedOrgId: orgId },
      });
    });
    res.status(403).json({
      success: false,
      message: 'Cross-tenant data manipulation prohibited.',
      errorCode: 'CROSS_TENANT_VIOLATION',
    });
    return;
  }

  next();
}
