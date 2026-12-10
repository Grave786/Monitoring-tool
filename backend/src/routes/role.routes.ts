import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Role, BUILT_IN_ROLES } from '../models/Role.js';
import { isBuiltInRole } from '../config/roles.js';
import { DEFAULT_CUSTOM_ROLE_PERMISSIONS, sanitizeTenantPermissions } from '../config/permissions.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const roleRouter = Router();

roleRouter.use(authenticateUser);
roleRouter.use(tenantGuard);

const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(50, 'Role name must be 50 characters or less'),
  monitoringLevel: z.enum(['level_1', 'level_2']),
  permissions: z.array(z.string()).optional(),
});

// GET /api/v1/roles - List custom roles for the authenticated user's organisation
roleRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const roles = await Role.find({ organisationId: req.organisationId })
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      data: roles,
      meta: { count: roles.length },
    });
  } catch (error) {
    logger.error(`Error listing roles: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve roles.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/roles - Create a custom role (Admin only)
roleRouter.post('/', requirePermission('roles.write'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { name, monitoringLevel, permissions: rawPermissions } = parsed.data;
    const normalizedName = name.toLowerCase();
    const orgId = req.organisationId;

    if (isBuiltInRole(normalizedName) || (BUILT_IN_ROLES as readonly string[]).includes(normalizedName)) {
      res.status(400).json({
        success: false,
        message: `Role name '${name}' conflicts with a built-in role.`,
        errorCode: 'BUILT_IN_ROLE_CONFLICT',
      });
      return;
    }

    const existing = await Role.findOne({ organisationId: orgId, normalizedName });
    if (existing) {
      res.status(409).json({
        success: false,
        message: `Role '${name}' already exists in this organisation.`,
        errorCode: 'ROLE_ALREADY_EXISTS',
      });
      return;
    }

    const sanitizedPermissions = sanitizeTenantPermissions(rawPermissions);
    const effectivePermissions =
      sanitizedPermissions.length > 0 ? sanitizedPermissions : [...DEFAULT_CUSTOM_ROLE_PERMISSIONS];

    const role = await Role.create({
      organisationId: orgId,
      name,
      normalizedName,
      monitoringLevel,
      permissions: effectivePermissions,
      createdBy: req.user?.userId,
    });

    void logAuditEvent({
      req,
      action: 'ROLE_CREATED',
      category: 'user_management',
      severity: 'info',
      resourceType: 'Role',
      resourceId: role._id.toString(),
      description: `Created custom role '${role.name}' (${role.monitoringLevel})`,
      details: { roleName: role.name, monitoringLevel: role.monitoringLevel, permissions: role.permissions },
    });

    res.status(201).json({
      success: true,
      message: 'Custom role created successfully.',
      data: role,
    });
  } catch (error) {
    logger.error(`Error creating custom role: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to create role.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
