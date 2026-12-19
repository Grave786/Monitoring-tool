import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { User, UserRole } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { Organisation } from '../models/Organisation.js';
import { Role, BUILT_IN_ROLES } from '../models/Role.js';
import { hashPassword } from '../utils/auth.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission, requireRoles, resolveRequestPermissions } from '../middlewares/rbac.middleware.js';
import { isPlatformRole } from '../config/roles.js';
import { getOrganisationMembers } from '../utils/orgMembers.js';
import { escapeRegex } from '../utils/istTime.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const userRouter = Router();

userRouter.use(authenticateUser);
userRouter.use(tenantGuard);

function generateTemporaryPassword(): string {
  const random = crypto.randomBytes(9).toString('base64url');
  return `Req@${random}1`;
}

// GET /api/v1/users - List all users (modern + legacy) in current organisation
userRouter.get('/', requirePermission('users.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId!;
    const { role, department, status, search, page, limit } = req.query;

    const allMembers = await getOrganisationMembers(orgId, {
      role: typeof role === 'string' && role.trim() ? role.trim() : undefined,
      department: typeof department === 'string' && department.trim() ? department.trim() : undefined,
      status: typeof status === 'string' && status.trim() ? status.trim() : undefined,
      search: typeof search === 'string' && search.trim() ? search.trim() : undefined,
    });

    const total = allMembers.length;
    const { page: pageNum, limit: limitNum, skip, hasPagination } = parsePagination(
      req.query as Record<string, unknown>,
      10,
      200
    );

    const paged = hasPagination
      ? allMembers.slice(skip, skip + limitNum)
      : allMembers;

    const effectiveLimit = hasPagination ? limitNum : Math.max(1, total);
    const meta = buildPaginationMeta(total, hasPagination ? pageNum : 1, effectiveLimit);

    res.json({
      success: true,
      data: paged,
      meta: {
        count: paged.length,
        ...meta,
      },
      pagination: meta,
    });
  } catch (error) {
    logger.error(`Error listing users: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve users.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

async function resolveAllowedRole(orgId: string | undefined, inputRole: string): Promise<UserRole | null> {
  const trimmed = inputRole.trim();
  const normalized = trimmed.toLowerCase();
  if (isPlatformRole(normalized)) return null;
  if ((BUILT_IN_ROLES as readonly string[]).includes(normalized)) {
    return normalized as UserRole;
  }
  const customRole = await Role.findOne({ organisationId: orgId, normalizedName: normalized }).lean();
  return customRole ? customRole.name : null;
}

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128).optional(),
  role: z.string().trim().min(1).max(50).default('employee'),
  department: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(80).optional(),
  mustChangePassword: z.boolean().optional(),
});

// POST /api/v1/users - Create new user in tenant
userRouter.post('/', requirePermission('users.create'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { name, email, password, role, department, designation } = parsed.data;
    const orgId = req.organisationId!;

    if (isPlatformRole(role)) {
      res.status(403).json({
        success: false,
        message: 'Tenant administrators cannot create platform super_admin accounts.',
        errorCode: 'SUPER_ADMIN_FORBIDDEN',
      });
      return;
    }

    const [org, currentMembers] = await Promise.all([
      Organisation.findById(orgId).select('limits').lean(),
      getOrganisationMembers(orgId),
    ]);
    const maxUsers = org?.limits?.maxUsers ?? 50;
    if (currentMembers.length >= maxUsers) {
      res.status(403).json({
        success: false,
        message: `User limit reached (${maxUsers}). Upgrade your plan or contact your platform administrator.`,
        errorCode: 'PLAN_LIMIT_REACHED',
      });
      return;
    }

    const resolvedRole = await resolveAllowedRole(orgId, role);
    if (!resolvedRole) {
      res.status(400).json({
        success: false,
        message: `Role '${role}' is not a valid built-in or custom role for this organisation.`,
        errorCode: 'INVALID_ROLE',
      });
      return;
    }

    // Reject email that already exists in users or employees (case-insensitive)
    const emailRegex = new RegExp(`^${escapeRegex(email.trim())}$`, 'i');
    const [existingUser, existingEmployee] = await Promise.all([
      User.findOne({ email: emailRegex }).select('_id').lean(),
      Employee.findOne({ email: emailRegex }).select('_id').lean(),
    ]);
    if (existingUser || existingEmployee) {
      res.status(409).json({
        success: false,
        message: `An account with email '${email}' already exists.`,
        errorCode: 'USER_EXISTS',
      });
      return;
    }

    const generatedTemp = !password;
    const rawPassword = password || generateTemporaryPassword();
    const passwordHash = await hashPassword(rawPassword);
    const mustChangePassword = parsed.data.mustChangePassword ?? generatedTemp;

    const user = await User.create({
      organisationId: orgId,
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: resolvedRole,
      department,
      designation,
      status: 'active',
      isActive: true,
      mustChangePassword,
    });

    logAuditEvent({
      req,
      action: 'USER_CREATED',
      category: 'user_management',
      severity: 'info',
      resourceType: 'User',
      resourceId: user._id.toString(),
      description: `Created new organization member: ${user.name} (${user.email}) with role '${user.role}'`,
      details: { role: user.role, department: user.department, designation: user.designation, mustChangePassword },
    });

    res.status(201).json({
      success: true,
      message: 'User created successfully.',
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        designation: user.designation,
        status: user.status,
        isActive: true,
        source: 'modern',
        mustChangePassword,
        createdAt: user.createdAt,
        ...(generatedTemp ? { temporaryPassword: rawPassword } : {}),
      },
    });
  } catch (error) {
    logger.error(`Error creating user: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to create user.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/users/:id - Get specific member (modern or legacy)
userRouter.get('/:id', requirePermission('users.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const members = await getOrganisationMembers(req.organisationId!);
    const member = members.find((m) => m.id === req.params.id);

    if (!member) {
      res.status(404).json({
        success: false,
        message: 'User not found in this organisation.',
        errorCode: 'USER_NOT_FOUND',
      });
      return;
    }

    res.json({ success: true, data: member });
  } catch (error) {
    logger.error(`Error getting user: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve user.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.string().trim().min(1).max(50).optional(),
  department: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(80).optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
  password: z.string().min(8).max(128).optional(),
});

// PATCH /api/v1/users/:id - Update user (modern or legacy)
userRouter.patch('/:id', requirePermission('users.update'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    if (parsed.data.password !== undefined && (req.user?.role || '').trim().toLowerCase() !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Forbidden. Only organisation admins can reset user passwords.',
        errorCode: 'INSUFFICIENT_PERMISSIONS',
      });
      return;
    }

    const orgId = req.organisationId!;
    const targetId = req.params.id;
    const members = await getOrganisationMembers(orgId);
    const targetMember = members.find((m) => m.id === targetId);

    if (!targetMember) {
      const [otherUser, otherEmp] = await Promise.all([
        User.findById(targetId).select('_id').lean(),
        Employee.findById(targetId).select('_id').lean(),
      ]);
      if (otherUser || otherEmp) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. Cannot modify a user belonging to another organisation.',
          errorCode: 'CROSS_TENANT_FORBIDDEN',
        });
        return;
      }
      res.status(404).json({
        success: false,
        message: 'User not found in this organisation.',
        errorCode: 'USER_NOT_FOUND',
      });
      return;
    }

    if (parsed.data.password !== undefined && targetMember.authSource === 'hrms') {
      res.status(400).json({
        success: false,
        message: 'Password is managed in HRMS.',
        errorCode: 'PASSWORD_MANAGED_IN_HRMS',
      });
      return;
    }

    if (parsed.data.role && isPlatformRole(parsed.data.role)) {
      res.status(403).json({
        success: false,
        message: 'Cannot assign super_admin role inside a tenant.',
        errorCode: 'SUPER_ADMIN_FORBIDDEN',
      });
      return;
    }

    let resolvedRole: UserRole | undefined;
    if (parsed.data.role) {
      const r = await resolveAllowedRole(orgId, parsed.data.role);
      if (!r) {
        res.status(400).json({
          success: false,
          message: `Role '${parsed.data.role}' is not a valid built-in or custom role for this organisation.`,
          errorCode: 'INVALID_ROLE',
        });
        return;
      }
      resolvedRole = r;
    }

    const isSelf = targetMember.id === req.user?.userId;
    const isDeactivating =
      parsed.data.status === 'inactive' || parsed.data.status === 'suspended';

    if (isDeactivating) {
      const effective = await resolveRequestPermissions(req);
      if (!effective.includes('users.delete')) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. Missing required permission: users.delete',
          errorCode: 'INSUFFICIENT_PERMISSIONS',
        });
        return;
      }
    }
    const isDemotingFromAdmin =
      targetMember.role.toLowerCase() === 'admin' &&
      resolvedRole !== undefined &&
      resolvedRole.toLowerCase() !== 'admin';

    if (isSelf && (isDeactivating || isDemotingFromAdmin)) {
      res.status(400).json({
        success: false,
        message: 'You cannot deactivate or demote your own account.',
        errorCode: 'SELF_MODIFICATION_FORBIDDEN',
      });
      return;
    }

    if (targetMember.role.toLowerCase() === 'admin' && targetMember.isActive && (isDeactivating || isDemotingFromAdmin)) {
      const activeAdmins = members.filter(
        (m) => m.role.toLowerCase() === 'admin' && m.isActive
      );
      if (activeAdmins.length <= 1) {
        res.status(400).json({
          success: false,
          message: 'Cannot deactivate or demote the last active admin of the organisation.',
          errorCode: 'LAST_ADMIN_PROTECTED',
        });
        return;
      }
    }

    const now = new Date();

    if (targetMember.source === 'modern') {
      const user = await User.findOne({ _id: targetId, organisationId: orgId });
      if (!user || isPlatformRole(user.role)) {
        res.status(404).json({
          success: false,
          message: 'User not found.',
          errorCode: 'USER_NOT_FOUND',
        });
        return;
      }

      if (parsed.data.name) user.name = parsed.data.name;
      if (resolvedRole) user.role = resolvedRole;
      if (parsed.data.department !== undefined) user.department = parsed.data.department;
      if (parsed.data.designation !== undefined) user.designation = parsed.data.designation;
      if (parsed.data.status) {
        user.status = parsed.data.status;
        user.isActive = parsed.data.status === 'active';
      }
      if (parsed.data.password) {
        user.passwordHash = await hashPassword(parsed.data.password);
        user.passwordChangedAt = now;
        user.mustChangePassword = true;
      }
      await user.save();
    } else {
      // Legacy employee: update employees AND matching users doc together (change nothing else)
      const empUpdates: Record<string, unknown> = {};
      const userUpdates: Record<string, unknown> = {};

      if (parsed.data.name) {
        empUpdates.name = parsed.data.name;
        const parts = parsed.data.name.trim().split(/\s+/);
        empUpdates.first_name = parts[0];
        empUpdates.last_name = parts.slice(1).join(' ');
        userUpdates.name = parsed.data.name;
      }
      if (parsed.data.department !== undefined) {
        empUpdates.department = parsed.data.department;
        userUpdates.department = parsed.data.department;
      }
      if (parsed.data.designation !== undefined) {
        empUpdates.designation = parsed.data.designation;
        userUpdates.designation = parsed.data.designation;
      }
      if (parsed.data.status) {
        const legacyStatus =
          parsed.data.status === 'active'
            ? 'Active'
            : parsed.data.status === 'suspended'
            ? 'Suspended'
            : 'Inactive';
        empUpdates.status = legacyStatus;
        userUpdates.status = legacyStatus;
        userUpdates.isActive = parsed.data.status === 'active';
      }
      if (resolvedRole) {
        const matchedRole = await Role.findOne({
          organisationId: orgId,
          normalizedName: resolvedRole.trim().toLowerCase(),
        })
          .select('_id')
          .lean();
        if (matchedRole) {
          empUpdates.role_id = matchedRole._id;
          userUpdates.role_id = matchedRole._id;
        }
      }
      if (parsed.data.password) {
        const newHash = await hashPassword(parsed.data.password);
        empUpdates.password = newHash;
        empUpdates.passwordChangedAt = now;
        userUpdates.passwordHash = newHash;
        userUpdates.passwordChangedAt = now;
        userUpdates.mustChangePassword = true;
      }

      if (Object.keys(empUpdates).length > 0) {
        await Employee.updateOne({ _id: targetMember._id }, { $set: empUpdates });
      }
      if (Object.keys(userUpdates).length > 0) {
        await User.updateOne({ _id: targetMember._id }, { $set: userUpdates });
      }
    }

    const updatedMembers = await getOrganisationMembers(orgId);
    const updatedMember = updatedMembers.find((m) => m.id === targetId);

    const action = parsed.data.password
      ? 'USER_PASSWORD_RESET'
      : parsed.data.status
      ? 'USER_STATUS_CHANGED'
      : parsed.data.role
      ? 'USER_ROLE_CHANGED'
      : 'USER_UPDATED';

    logAuditEvent({
      req,
      action,
      category: 'user_management',
      severity: parsed.data.role || parsed.data.status || parsed.data.password ? 'warning' : 'info',
      resourceType: targetMember.source === 'legacy' ? 'Employee' : 'User',
      resourceId: targetId,
      description: `Updated member ${targetMember.name} (${targetMember.email})`,
      details: {
        changedFields: Object.keys(parsed.data).filter((k) => k !== 'password'),
        source: targetMember.source,
      },
    });

    res.json({
      success: true,
      message: 'User updated successfully.',
      data: updatedMember || targetMember,
    });
  } catch (error) {
    logger.error(`Error updating user: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to update user.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const resetPasswordSchema = z.object({
  temporaryPassword: z.string().min(8).max(128).optional(),
});

// POST /api/v1/users/:id/reset-password - Set one-time temporary password & invalidate old sessions (Admin only)
userRouter.post('/:id/reset-password', requireRoles('admin'), requirePermission('users.reset_password'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Invalid password reset request.',
        errorCode: 'VALIDATION_ERROR',
      });
      return;
    }

    const orgId = req.organisationId!;
    const targetId = req.params.id;
    const members = await getOrganisationMembers(orgId);
    const targetMember = members.find((m) => m.id === targetId);

    if (!targetMember) {
      const [otherUser, otherEmp] = await Promise.all([
        User.findById(targetId).select('_id').lean(),
        Employee.findById(targetId).select('_id').lean(),
      ]);
      if (otherUser || otherEmp) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. Cannot reset password for a user in another organisation.',
          errorCode: 'CROSS_TENANT_FORBIDDEN',
        });
        return;
      }
      res.status(404).json({
        success: false,
        message: 'User not found in this organisation.',
        errorCode: 'USER_NOT_FOUND',
      });
      return;
    }

    if (targetMember.authSource === 'hrms') {
      res.status(400).json({
        success: false,
        message: 'Password is managed in HRMS.',
        errorCode: 'PASSWORD_MANAGED_IN_HRMS',
      });
      return;
    }

    const tempPassword = parsed.data.temporaryPassword || generateTemporaryPassword();
    const newHash = await hashPassword(tempPassword);
    const now = new Date();

    if (targetMember.source === 'modern') {
      const user = await User.findOne({ _id: targetId, organisationId: orgId });
      if (!user || isPlatformRole(user.role)) {
        res.status(404).json({
          success: false,
          message: 'User not found.',
          errorCode: 'USER_NOT_FOUND',
        });
        return;
      }
      user.passwordHash = newHash;
      user.passwordChangedAt = now;
      user.mustChangePassword = true;
      await user.save();
    } else {
      await Employee.updateOne(
        { _id: targetMember._id },
        { $set: { password: newHash, passwordChangedAt: now } }
      );
      await User.updateOne(
        { _id: targetMember._id },
        { $set: { passwordHash: newHash, passwordChangedAt: now, mustChangePassword: true } }
      );
    }

    logAuditEvent({
      req,
      action: 'USER_PASSWORD_RESET',
      category: 'user_management',
      severity: 'warning',
      resourceType: targetMember.source === 'legacy' ? 'Employee' : 'User',
      resourceId: targetId,
      description: `Set temporary password for ${targetMember.name} (${targetMember.email})`,
      details: { source: targetMember.source, mustChangePassword: true },
    });

    res.json({
      success: true,
      message: 'Temporary password set. Existing sessions have been invalidated.',
      data: {
        userId: targetId,
        temporaryPassword: tempPassword,
        mustChangePassword: true,
      },
    });
  } catch (error) {
    logger.error(`Error resetting user password: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to reset user password.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
