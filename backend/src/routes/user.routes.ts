import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { User, UserRole } from '../models/User.js';
import { Organisation } from '../models/Organisation.js';
import { Role, BUILT_IN_ROLES } from '../models/Role.js';
import { hashPassword } from '../utils/auth.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const userRouter = Router();

userRouter.use(authenticateUser);
userRouter.use(tenantGuard);

// GET /api/v1/users - List users in current organisation
userRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { role, department, status, search } = req.query;

    const query: Record<string, unknown> = { organisationId: orgId };

    if (role) query.role = role;
    if (department) query.department = department;
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: String(search), $options: 'i' } },
        { email: { $regex: String(search), $options: 'i' } },
      ];
    }

    const users = await User.find(query)
      .select('-passwordHash -password -previewPassword')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({
      success: true,
      data: users,
      meta: { count: users.length },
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
  if ((BUILT_IN_ROLES as readonly string[]).includes(normalized)) {
    return normalized as UserRole;
  }
  const customRole = await Role.findOne({ organisationId: orgId, normalizedName: normalized }).lean();
  return customRole ? customRole.name : null;
}

const createUserSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.string().trim().min(1).max(50).default('employee'),
  department: z.string().optional(),
  designation: z.string().optional(),
});

// POST /api/v1/users - Create new employee/user in tenant (Admin & HR)
userRouter.post('/', requireRoles('admin', 'hr'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { name, email, password, role, department, designation } = parsed.data;
    const orgId = req.organisationId;

    const [org, currentUserCount] = await Promise.all([
      Organisation.findById(orgId).select('limits').lean(),
      User.countDocuments({ organisationId: orgId }),
    ]);
    const maxUsers = org?.limits?.maxUsers ?? 50;
    if (currentUserCount >= maxUsers) {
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

    // Check email uniqueness within tenant
    const existing = await User.findOne({ organisationId: orgId, email: email.toLowerCase() });
    if (existing) {
      res.status(409).json({
        success: false,
        message: `User with email '${email}' already exists in this organisation.`,
        errorCode: 'USER_EXISTS',
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      organisationId: orgId,
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: resolvedRole,
      department,
      designation,
      status: 'active',
    });

    logAuditEvent({
      req,
      action: 'USER_CREATED',
      category: 'user_management',
      severity: 'info',
      resourceType: 'User',
      resourceId: user._id.toString(),
      description: `Created new organization member: ${user.name} (${user.email}) with role '${user.role}'`,
      details: { role: user.role, department: user.department, designation: user.designation },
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
        createdAt: user.createdAt,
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

// GET /api/v1/users/:id - Get specific user
userRouter.get('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findOne({
      _id: req.params.id,
      organisationId: req.organisationId,
    }).select('-passwordHash -password -previewPassword');

    if (!user) {
      res.status(404).json({
        success: false,
        message: 'User not found in this organisation.',
        errorCode: 'USER_NOT_FOUND',
      });
      return;
    }

    res.json({ success: true, data: user });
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
  name: z.string().min(2).max(100).optional(),
  role: z.string().trim().min(1).max(50).optional(),
  department: z.string().optional(),
  designation: z.string().optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
  password: z.string().min(6).optional(),
});

// PATCH /api/v1/users/:id - Update user (Admin or Manager/HR)
userRouter.patch('/:id', requireRoles('admin', 'hr'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const user = await User.findOne({
      _id: req.params.id,
      organisationId: req.organisationId,
    });

    if (!user) {
      res.status(404).json({
        success: false,
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      });
      return;
    }

    if (parsed.data.name) user.name = parsed.data.name;
    if (parsed.data.role) {
      const resolvedRole = await resolveAllowedRole(req.organisationId, parsed.data.role);
      if (!resolvedRole) {
        res.status(400).json({
          success: false,
          message: `Role '${parsed.data.role}' is not a valid built-in or custom role for this organisation.`,
          errorCode: 'INVALID_ROLE',
        });
        return;
      }
      user.role = resolvedRole;
    }
    if (parsed.data.department !== undefined) user.department = parsed.data.department;
    if (parsed.data.designation !== undefined) user.designation = parsed.data.designation;
    if (parsed.data.status) user.status = parsed.data.status;
    if (parsed.data.password) {
      user.passwordHash = await hashPassword(parsed.data.password);
    }

    await user.save();

    logAuditEvent({
      req,
      action: parsed.data.role ? 'USER_ROLE_CHANGED' : 'USER_UPDATED',
      category: 'user_management',
      severity: parsed.data.role || parsed.data.status ? 'warning' : 'info',
      resourceType: 'User',
      resourceId: user._id.toString(),
      description: `Updated profile/role for member ${user.name} (${user.email})`,
      details: { changedFields: Object.keys(parsed.data) },
    });

    res.json({
      success: true,
      message: 'User updated successfully.',
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        designation: user.designation,
        status: user.status,
        updatedAt: user.updatedAt,
      },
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
