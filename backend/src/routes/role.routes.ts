import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Role, BUILT_IN_ROLES } from '../models/Role.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { isBuiltInRole, isPlatformRole } from '../config/roles.js';
import { DEFAULT_CUSTOM_ROLE_PERMISSIONS, sanitizeTenantPermissions } from '../config/permissions.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission, resolveRequestPermissions } from '../middlewares/rbac.middleware.js';
import { escapeRegex } from '../utils/istTime.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const roleRouter = Router();

roleRouter.use(authenticateUser);
roleRouter.use(tenantGuard);

const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(50, 'Role name must be 50 characters or less'),
  monitoringLevel: z.enum(['level_1', 'level_2']),
  permissions: z.array(z.string()).optional(),
});

const updateRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(50, 'Role name must be 50 characters or less')
    .optional(),
  monitoringLevel: z.enum(['level_1', 'level_2']).optional(),
  permissions: z.array(z.string()).optional(),
});

// GET /api/v1/roles - List custom roles for the authenticated user's organisation (supports pagination)
roleRouter.get('/', requirePermission('roles.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId!;
    const { search, monitoringLevel } = req.query;
    const { page, limit, skip, hasPagination } = parsePagination(req.query as Record<string, unknown>, 10, 100);

    const filter: Record<string, unknown> = {
      organisationId: new mongoose.Types.ObjectId(orgId),
    };

    if (typeof monitoringLevel === 'string' && ['level_1', 'level_2'].includes(monitoringLevel)) {
      filter.monitoringLevel = monitoringLevel;
    }
    if (typeof search === 'string' && search.trim()) {
      const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      filter.$or = [{ name: safeRegex }, { role_name: safeRegex }, { normalizedName: safeRegex }];
    }

    const total = await Role.countDocuments(filter);
    const query = Role.find(filter).sort({ name: 1, role_name: 1 });
    if (hasPagination) {
      query.skip(skip).limit(limit);
    }
    const roles = await query.lean();

    const effectiveLimit = hasPagination ? limit : Math.max(1, total);
    const meta = buildPaginationMeta(total, hasPagination ? page : 1, effectiveLimit);

    res.json({
      success: true,
      data: roles,
      meta: {
        count: roles.length,
        ...meta,
      },
      pagination: meta,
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

// POST /api/v1/roles - Create a custom role
roleRouter.post('/', requirePermission('roles.create'), async (req: Request, res: Response): Promise<void> => {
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

    if (
      isPlatformRole(normalizedName) ||
      isBuiltInRole(normalizedName) ||
      (BUILT_IN_ROLES as readonly string[]).includes(normalizedName)
    ) {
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

// PATCH /api/v1/roles/:id - Update a custom role in current organisation
roleRouter.patch('/:id', requirePermission('roles.update'), async (req: Request, res: Response): Promise<void> => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400).json({ success: false, message: 'Invalid role ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const orgId = req.organisationId!;
    const role = await Role.findOne({ _id: req.params.id, organisationId: orgId });
    if (!role) {
      res.status(404).json({
        success: false,
        message: 'Role not found in this organisation.',
        errorCode: 'ROLE_NOT_FOUND',
      });
      return;
    }

    if (parsed.data.name) {
      const normalizedName = parsed.data.name.toLowerCase();
      if (
        isPlatformRole(normalizedName) ||
        isBuiltInRole(normalizedName) ||
        (BUILT_IN_ROLES as readonly string[]).includes(normalizedName)
      ) {
        res.status(400).json({
          success: false,
          message: `Role name '${parsed.data.name}' conflicts with a built-in role.`,
          errorCode: 'BUILT_IN_ROLE_CONFLICT',
        });
        return;
      }

      const duplicate = await Role.findOne({
        organisationId: orgId,
        normalizedName,
        _id: { $ne: role._id },
      }).lean();
      if (duplicate) {
        res.status(409).json({
          success: false,
          message: `Role '${parsed.data.name}' already exists in this organisation.`,
          errorCode: 'ROLE_ALREADY_EXISTS',
        });
        return;
      }

      role.name = parsed.data.name;
      role.normalizedName = normalizedName;
    }

    if (parsed.data.monitoringLevel) {
      role.monitoringLevel = parsed.data.monitoringLevel;
    }

    if (parsed.data.permissions) {
      const effective = await resolveRequestPermissions(req);
      if (!effective.includes('roles.assign_permissions')) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. Missing required permission: roles.assign_permissions',
          errorCode: 'INSUFFICIENT_PERMISSIONS',
        });
        return;
      }
      const sanitized = sanitizeTenantPermissions(parsed.data.permissions);
      role.permissions = sanitized.length > 0 ? sanitized : [...DEFAULT_CUSTOM_ROLE_PERMISSIONS];
    }

    await role.save();

    void logAuditEvent({
      req,
      action: 'ROLE_UPDATED',
      category: 'user_management',
      severity: 'info',
      resourceType: 'Role',
      resourceId: role._id.toString(),
      description: `Updated custom role '${role.name}'`,
      details: { roleName: role.name, monitoringLevel: role.monitoringLevel },
    });

    res.json({
      success: true,
      message: 'Role updated successfully.',
      data: role,
    });
  } catch (error) {
    logger.error(`Error updating role: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to update role.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// DELETE /api/v1/roles/:id - Delete a custom role if unassigned
roleRouter.delete('/:id', requirePermission('roles.delete'), async (req: Request, res: Response): Promise<void> => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400).json({ success: false, message: 'Invalid role ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const orgId = req.organisationId!;
    const role = await Role.findOne({ _id: req.params.id, organisationId: orgId });
    if (!role) {
      res.status(404).json({
        success: false,
        message: 'Role not found in this organisation.',
        errorCode: 'ROLE_NOT_FOUND',
      });
      return;
    }

    const roleDisplay = role.name || role.role_name || '';
    const [assignedUsers, assignedEmployees] = await Promise.all([
      User.countDocuments({ organisationId: orgId, role: { $regex: `^${escapeRegex(roleDisplay)}$`, $options: 'i' } }),
      Employee.countDocuments({ role_id: role._id }),
    ]);

    if (assignedUsers > 0 || assignedEmployees > 0) {
      res.status(400).json({
        success: false,
        message: 'Cannot delete a role that is currently assigned to users or employees.',
        errorCode: 'ROLE_IN_USE',
      });
      return;
    }

    await Role.deleteOne({ _id: role._id, organisationId: orgId });

    void logAuditEvent({
      req,
      action: 'ROLE_DELETED',
      category: 'user_management',
      severity: 'warning',
      resourceType: 'Role',
      resourceId: role._id.toString(),
      description: `Deleted custom role '${roleDisplay}'`,
      details: { roleName: roleDisplay },
    });

    res.json({
      success: true,
      message: 'Role deleted successfully.',
    });
  } catch (error) {
    logger.error(`Error deleting role: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to delete role.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
