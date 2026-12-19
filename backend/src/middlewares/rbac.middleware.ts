import { Request, Response, NextFunction } from 'express';
import { UserRole, isBuiltInTenantRole, isPlatformRole } from '../config/roles.js';
import { Permission, resolveEffectivePermissions, sanitizeTenantPermissions } from '../config/permissions.js';
import { Role } from '../models/Role.js';
import { Employee } from '../models/Employee.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export async function resolveRequestPermissions(req: Request): Promise<Permission[]> {
  if (!req.user) return [];
  if (req.user.permissions) {
    return req.user.permissions;
  }

  const role = req.user.role;
  let perms: Permission[];

  if (isPlatformRole(role)) {
    perms = resolveEffectivePermissions(role);
  } else {
    const userDoc = req.user.userId
      ? await User.findById(req.user.userId).select('authSource role').lean()
      : null;

    const emp =
      !env.HRMS_AUTH_ENABLED && req.user.userId
        ? await Employee.findById(req.user.userId)
            .select('role_id additional_permissions blocked_permissions')
            .lean()
        : !userDoc && req.user.userId
        ? await Employee.findById(req.user.userId)
            .select('role_id additional_permissions blocked_permissions')
            .lean()
        : null;

    if (emp) {
      const roleDoc = emp.role_id
        ? await Role.findById(emp.role_id).select('name role_name permissions CrmPermissions').lean()
        : null;
      const rawRoleName = String(roleDoc?.name || (roleDoc as any)?.role_name || role).trim();
      const resolvedRoleName = isPlatformRole(rawRoleName) ? 'employee' : rawRoleName;
      let managerScope: 'team' | 'all' = 'team';
      if (resolvedRoleName.toLowerCase() === 'manager' && req.organisationId) {
        const org = await Organisation.findById(req.organisationId).select('settings.managerScope').lean();
        if (org?.settings?.managerScope === 'all') managerScope = 'all';
      }
      const rolePermsInput = [
        ...(roleDoc?.permissions || []),
        ...((roleDoc?.CrmPermissions as string[] | undefined) || []),
      ];
      const basePerms = resolveEffectivePermissions(resolvedRoleName, emp.role_id ? rolePermsInput : undefined, managerScope);
      const extraPerms = sanitizeTenantPermissions(emp.additional_permissions);
      const blockedSet = new Set<string>([
        ...(emp.blocked_permissions || []),
        ...sanitizeTenantPermissions(emp.blocked_permissions),
      ]);
      perms = Array.from(new Set<Permission>([...basePerms, ...extraPerms])).filter(
        (p) => !blockedSet.has(p)
      );
    } else if (isBuiltInTenantRole(role)) {
      let managerScope: 'team' | 'all' = 'team';
      if (role.trim().toLowerCase() === 'manager' && req.organisationId) {
        const org = await Organisation.findById(req.organisationId)
          .select('settings.managerScope')
          .lean();
        if (org?.settings?.managerScope === 'all') {
          managerScope = 'all';
        }
      }
      perms = resolveEffectivePermissions(role, undefined, managerScope);
    } else {
      const customRole = req.organisationId
        ? await Role.findOne({
            organisationId: req.organisationId,
            normalizedName: role.trim().toLowerCase(),
          })
            .select('permissions CrmPermissions')
            .lean()
        : null;
      const rolePermsInput = [
        ...(customRole?.permissions || []),
        ...((customRole?.CrmPermissions as string[] | undefined) || []),
      ];
      perms = resolveEffectivePermissions(role, customRole ? rolePermsInput : undefined);
    }
  }

  req.user.permissions = perms;
  return perms;
}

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

export function requirePermission(...requiredPermissions: Permission[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required before checking permissions.',
        errorCode: 'UNAUTHENTICATED',
      });
      return;
    }

    const effective = await resolveRequestPermissions(req);
    const hasAll = requiredPermissions.every((perm) => effective.includes(perm));

    if (!hasAll) {
      logger.warn(
        `Permission Forbidden: User ${req.user.userId} (role '${req.user.role}') lacks [${requiredPermissions.join(', ')}] on ${req.method} ${req.originalUrl}`
      );
      res.status(403).json({
        success: false,
        message: `Forbidden. Missing required permission(s): [${requiredPermissions.join(', ')}]`,
        errorCode: 'INSUFFICIENT_PERMISSIONS',
      });
      return;
    }

    next();
  };
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication required.',
      errorCode: 'UNAUTHENTICATED',
    });
    return;
  }

  if (!isPlatformRole(req.user.role)) {
    logger.warn(`Platform Forbidden: User ${req.user.userId} (role '${req.user.role}') attempted to access platform endpoint ${req.method} ${req.originalUrl}`);
    res.status(403).json({
      success: false,
      message: 'Forbidden. Platform super_admin privileges required.',
      errorCode: 'SUPER_ADMIN_REQUIRED',
    });
    return;
  }

  next();
}
