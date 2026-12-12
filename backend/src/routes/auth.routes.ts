import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Organisation, normalizeOrganisationDoc } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { Role } from '../models/Role.js';
import { hashPassword, generateTokenPair, verifyRefreshToken, verifyAccessToken } from '../utils/auth.js';
import { Computer } from '../models/Computer.js';
import { Attendance } from '../models/Attendance.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { resolveRequestPermissions } from '../middlewares/rbac.middleware.js';
import { authRateLimiter, createRateLimiter } from '../middlewares/rateLimiter.js';
import { env } from '../config/env.js';
import { PLATFORM_ROLE, isPlatformRole } from '../config/roles.js';
import {
  Permission,
  resolveEffectivePermissions,
  sanitizeTenantPermissions,
} from '../config/permissions.js';
import { logAuditEvent, extractClientIp } from '../utils/auditLogger.js';
import { escapeRegex, getIstDateString } from '../utils/istTime.js';
import { checkUserSessionValidity } from '../utils/orgMembers.js';
import { logger } from '../utils/logger.js';

export const authRouter = Router();

const registerOrgSchema = z.object({
  organisationName: z.string().min(2).max(100),
  organisationSlug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens'),
  adminName: z.string().min(2).max(100),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(8, 'Password must be at least 8 characters long'),
  plan: z.enum(['starter', 'business', 'enterprise']).default('starter'),
});

// GET /config - Public registration availability
authRouter.get('/config', (_req: Request, res: Response): void => {
  res.json({
    success: true,
    data: {
      registrationOpen: env.ALLOW_PUBLIC_REGISTRATION,
    },
  });
});

// POST /register-org
authRouter.post('/register-org', authRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!env.ALLOW_PUBLIC_REGISTRATION) {
      res.status(403).json({
        success: false,
        message: 'Registration is closed. Contact your platform administrator.',
        errorCode: 'REGISTRATION_CLOSED',
      });
      return;
    }

    const parsed = registerOrgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { organisationName, organisationSlug, adminName, adminEmail, adminPassword, plan } = parsed.data;

    // Check if organization slug or org_id is already in use
    const normalizedSlug = organisationSlug.toLowerCase();
    const existingOrg = await Organisation.findOne({
      $or: [{ slug: normalizedSlug }, { org_id: organisationSlug }],
    });
    if (existingOrg) {
      res.status(409).json({
        success: false,
        message: `Organisation slug '${organisationSlug}' is already registered. Please choose another identifier.`,
        errorCode: 'SLUG_ALREADY_EXISTS',
      });
      return;
    }

    const nowTs = new Date();
    // Create Organisation
    const organisation = await Organisation.create({
      org_name: organisationName,
      org_id: normalizedSlug,
      name: organisationName,
      slug: normalizedSlug,
      plan,
      status: 'active',
      created_at: nowTs,
      updated_at: nowTs,
    });

    // Hash admin password
    const passwordHash = await hashPassword(adminPassword);

    // Create Root Admin User
    const adminUser = await User.create({
      organisationId: organisation._id,
      name: adminName,
      email: adminEmail.toLowerCase(),
      passwordHash,
      role: 'admin',
      status: 'active',
      department: 'Executive',
      designation: 'Tenant Administrator',
    });

    organisation.admin_id = adminUser._id as any;
    await organisation.save();

    // Generate JWT pair
    const tokens = generateTokenPair({
      userId: adminUser._id.toString(),
      organisationId: organisation._id.toString(),
      role: adminUser.role,
      email: adminUser.email,
    });

    logger.info(`New organisation registered: '${organisation.name}' (${organisation.slug}) with admin ${adminUser.email}`);

    logAuditEvent({
      organisationId: organisation._id,
      userId: adminUser._id,
      actorName: adminUser.name,
      actorEmail: adminUser.email,
      action: 'USER_CREATED',
      category: 'user_management',
      severity: 'info',
      resourceType: 'Organisation',
      resourceId: organisation._id.toString(),
      description: `New tenant organisation '${organisation.name}' created by ${adminUser.email}`,
      req,
    });

    const permissions = resolveEffectivePermissions(adminUser.role);

    res.status(201).json({
      success: true,
      message: 'Organisation and administrator created successfully.',
      data: {
        tokens,
        user: {
          id: adminUser._id,
          name: adminUser.name,
          email: adminUser.email,
          role: adminUser.role,
          department: adminUser.department,
          designation: adminUser.designation,
          mustChangePassword: Boolean(adminUser.mustChangePassword),
          permissions,
        },
        organisation: normalizeOrganisationDoc(organisation),
        permissions,
      },
    });
  } catch (error) {
    logger.error(`Error during organisation registration: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to complete registration.',
      errorCode: 'REGISTRATION_FAILED',
    });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  organisationSlug: z.string().optional(),
});

async function authenticateLegacyEmployee(
  employee: any,
  password: string,
  req: Request,
  res: Response
): Promise<void> {
  const empStatus = String(employee.status || '').trim().toLowerCase();
  if (empStatus !== 'active' && empStatus !== 'approved') {
    res.status(403).json({
      success: false,
      message: 'Your account is suspended or inactive. Please contact your administrator.',
      errorCode: 'ACCOUNT_INACTIVE',
    });
    return;
  }

  const isEmpMatch = await employee.comparePassword(password);
  if (!isEmpMatch) {
    res.status(401).json({
      success: false,
      message: 'Invalid email or password.',
      errorCode: 'INVALID_CREDENTIALS',
    });
    return;
  }

  const empOrg = await Organisation.findOne({
    $or: [{ org_id: employee.org_id }, { slug: String(employee.org_id || '').toLowerCase() }],
  });
  if (!empOrg || empOrg.status === 'suspended') {
    res.status(403).json({
      success: false,
      message: 'Organisation is suspended or unavailable.',
      errorCode: 'ORGANISATION_SUSPENDED',
    });
    return;
  }

  const roleDoc = employee.role_id ? await Role.findById(employee.role_id).lean() : null;
  const rawRoleName = String(roleDoc?.name || (roleDoc as any)?.role_name || 'employee').trim();
  const resolvedRoleName = isPlatformRole(rawRoleName) ? 'employee' : rawRoleName;

  const managerScope = empOrg.settings?.managerScope === 'all' ? 'all' : 'team';
  const rolePermsInput = [
    ...(roleDoc?.permissions || []),
    ...((roleDoc?.CrmPermissions as string[] | undefined) || []),
  ];
  const basePerms = resolveEffectivePermissions(resolvedRoleName, rolePermsInput, managerScope);
  const extraPerms = sanitizeTenantPermissions(employee.additional_permissions);
  const blockedSet = new Set<string>([
    ...(employee.blocked_permissions || []),
    ...sanitizeTenantPermissions(employee.blocked_permissions),
  ]);
  const finalPermissions = Array.from(new Set<Permission>([...basePerms, ...extraPerms])).filter(
    (p) => !blockedSet.has(p)
  );

  const displayName =
    employee.name ||
    [employee.first_name, employee.last_name].filter(Boolean).join(' ').trim() ||
    employee.email;

  const tokens = generateTokenPair({
    userId: employee._id.toString(),
    organisationId: empOrg._id.toString(),
    role: resolvedRoleName,
    email: employee.email,
  });

  logAuditEvent({
    organisationId: empOrg._id,
    userId: employee._id as any,
    actorName: displayName,
    actorEmail: employee.email,
    action: 'AUTH_LOGIN_SUCCESS',
    category: 'authentication',
    severity: 'info',
    resourceType: 'Employee',
    resourceId: employee._id.toString(),
    description: `Successful employee authentication for ${displayName} (${resolvedRoleName})`,
    req,
  });

  const overlapUser = await User.findById(employee._id).select('mustChangePassword').lean();

  res.json({
    success: true,
    message: 'Login successful.',
    data: {
      tokens,
      user: {
        id: employee._id,
        emp_id: employee.emp_id,
        name: displayName,
        first_name: employee.first_name,
        last_name: employee.last_name,
        email: employee.email,
        role: resolvedRoleName,
        mustChangePassword: Boolean(overlapUser?.mustChangePassword),
        permissions: finalPermissions,
      },
      organisation: normalizeOrganisationDoc(empOrg),
      permissions: finalPermissions,
    },
  });
}

// POST /login
authRouter.post('/login', authRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid credentials format',
        errors: parsed.error.format(),
      });
      return;
    }

    const { email, password, organisationSlug } = parsed.data;

    let targetOrgId;
    let targetOrgDoc: any = null;
    if (organisationSlug) {
      const org = await Organisation.findOne({
        $or: [{ slug: organisationSlug.toLowerCase() }, { org_id: organisationSlug.trim() }],
        status: { $ne: 'suspended' },
      });
      if (!org) {
        res.status(404).json({
          success: false,
          message: `Organisation '${organisationSlug}' not found or inactive.`,
          errorCode: 'ORGANISATION_NOT_FOUND',
        });
        return;
      }
      targetOrgId = org._id;
      targetOrgDoc = org;
    }

    const query: Record<string, unknown> = { email: email.toLowerCase() };
    if (targetOrgId) {
      query.organisationId = targetOrgId;
    }

    const user = await User.findOne(query);
    if (!user) {
      // Fallback: Authenticate against legacy employees collection (case-insensitive email)
      const empQuery: Record<string, unknown> = {
        email: { $regex: `^${escapeRegex(email.trim())}$`, $options: 'i' },
      };
      if (targetOrgDoc) {
        empQuery.org_id = targetOrgDoc.org_id || targetOrgDoc.slug;
      }
      const employee = await Employee.findOne(empQuery);
      if (!employee) {
        if (targetOrgId) {
          logAuditEvent({
            organisationId: targetOrgId.toString(),
            actorName: email.split('@')[0],
            actorEmail: email,
            action: 'AUTH_LOGIN_FAILED',
            category: 'authentication',
            severity: 'warning',
            resourceType: 'User',
            description: `Failed login attempt for non-existent account ${email}`,
            req,
          });
        }
        res.status(401).json({
          success: false,
          message: 'Invalid email or password.',
          errorCode: 'INVALID_CREDENTIALS',
        });
        return;
      }

      await authenticateLegacyEmployee(employee, password, req, res);
      return;
    }

    const normalizedStatus = String(user.status || '').trim().toLowerCase();
    const isExplicitlyDisabled = user.isActive === false;
    const isAccountAllowed =
      !isExplicitlyDisabled &&
      (normalizedStatus === 'active' ||
        normalizedStatus === 'approved' ||
        (normalizedStatus === '' && user.isActive === true));

    if (!isAccountAllowed) {
      logAuditEvent({
        organisationId: user.organisationId ?? undefined,
        userId: user._id,
        actorName: user.name,
        actorEmail: user.email,
        action: 'AUTH_LOGIN_FAILED',
        category: 'authentication',
        severity: 'warning',
        resourceType: 'User',
        resourceId: user._id.toString(),
        description: `Blocked login attempt for inactive account ${user.email}`,
        req,
      });
      res.status(403).json({
        success: false,
        message: 'Your account is suspended or inactive. Please contact your administrator.',
        errorCode: 'ACCOUNT_INACTIVE',
      });
      return;
    }

    if (!isPlatformRole(user.role) && (!user.passwordHash || !user.organisationId)) {
      const empQuery: Record<string, unknown> = {
        _id: user._id,
        email: { $regex: `^${escapeRegex(email.trim())}$`, $options: 'i' },
      };
      if (targetOrgDoc) {
        empQuery.org_id = targetOrgDoc.org_id || targetOrgDoc.slug;
      }
      const employee = await Employee.findOne(empQuery);
      if (employee) {
        await authenticateLegacyEmployee(employee, password, req, res);
        return;
      }
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
        errorCode: 'INVALID_CREDENTIALS',
      });
      return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      logAuditEvent({
        organisationId: user.organisationId ?? undefined,
        userId: user._id,
        actorName: user.name,
        actorEmail: user.email,
        action: 'AUTH_LOGIN_FAILED',
        category: 'authentication',
        severity: 'warning',
        resourceType: 'User',
        resourceId: user._id.toString(),
        description: `Failed login attempt (bad password) for ${user.email}`,
        req,
      });
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
        errorCode: 'INVALID_CREDENTIALS',
      });
      return;
    }

    // Platform super_admin login (no organisationId)
    if (isPlatformRole(user.role)) {
      user.lastLoginAt = new Date();
      await user.save();

      const tokens = generateTokenPair({
        userId: user._id.toString(),
        organisationId: null,
        role: user.role,
        email: user.email,
      });

      const permissions = resolveEffectivePermissions(user.role);

      logAuditEvent({
        userId: user._id,
        actorName: user.name,
        actorEmail: user.email,
        action: 'AUTH_LOGIN_SUCCESS',
        category: 'platform',
        severity: 'info',
        resourceType: 'User',
        resourceId: user._id.toString(),
        description: `Platform super_admin authentication for ${user.email}`,
        req,
      });

      res.json({
        success: true,
        message: 'Login successful.',
        data: {
          tokens,
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            department: user.department,
            designation: user.designation,
            mustChangePassword: Boolean(user.mustChangePassword),
            permissions,
          },
          organisation: null,
          permissions,
        },
      });
      return;
    }

    // Fetch user's organisation (do not classify missing status on legacy orgs as suspended)
    const organisation = await Organisation.findById(user.organisationId);
    if (!organisation || organisation.status === 'suspended') {
      res.status(403).json({
        success: false,
        message: 'Organisation is suspended or unavailable.',
        errorCode: 'ORGANISATION_SUSPENDED',
      });
      return;
    }

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    // Generate tokens
    const tokens = generateTokenPair({
      userId: user._id.toString(),
      organisationId: organisation._id.toString(),
      role: user.role,
      email: user.email,
    });

    const managerScope = organisation.settings?.managerScope === 'all' ? 'all' : 'team';
    const permissions = resolveEffectivePermissions(user.role, undefined, managerScope);

    logAuditEvent({
      organisationId: user.organisationId ?? undefined,
      userId: user._id,
      actorName: user.name,
      actorEmail: user.email,
      action: 'AUTH_LOGIN_SUCCESS',
      category: 'authentication',
      severity: 'info',
      resourceType: 'User',
      resourceId: user._id.toString(),
      description: `Successful user authentication for ${user.name} (${user.role})`,
      req,
    });

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        tokens,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          designation: user.designation,
          mustChangePassword: Boolean(user.mustChangePassword),
          permissions,
        },
        organisation: normalizeOrganisationDoc(organisation),
        permissions,
      },
    });
  } catch (error) {
    logger.error(`Login error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Internal server error during login.',
      errorCode: 'LOGIN_FAILED',
    });
  }
});

const logoutRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  name: 'auth_logout',
  message: 'Too many logout requests. Please slow down.',
  logSecurityAudit: false,
});

const logoutSchema = z.object({
  reason: z.enum(['sign_out', 'session_expired', 'auto_inactivity', 'app_closed']).default('sign_out'),
});

// POST /logout - Record explicit app logout (web JWT or agent device token) without modifying attendance
authRouter.post('/logout', logoutRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = logoutSchema.safeParse(req.body ?? {});
    const reason = parsed.success ? parsed.data.reason : 'sign_out';

    const deviceToken =
      (req.headers['x-device-token'] as string) ||
      (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);
    const orgHeader = req.headers['x-organisation-id'] as string | undefined;

    let orgId: string | undefined;
    let userId: string | undefined;
    let source: 'agent' | 'web' | undefined;
    let computerId: string | undefined;
    let computerName: string | undefined;

    // 1. Try device token first (agent); valid device token succeeds even if JWT is expired
    if (deviceToken) {
      const computer = await Computer.findOne({ deviceToken, status: { $ne: 'revoked' } })
        .select('_id organisationId assignedUserId computerName')
        .lean();
      if (computer && (!orgHeader || computer.organisationId.toString() === orgHeader)) {
        orgId = computer.organisationId.toString();
        userId = computer.assignedUserId ? computer.assignedUserId.toString() : undefined;
        computerId = computer._id.toString();
        computerName = computer.computerName;
        source = 'agent';
      }
    }

    let isPlatformUser = false;

    // 2. Check Bearer JWT (if web, or to enrich userId if device had no assignedUserId)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ') && !authHeader.startsWith('Bearer dev_')) {
      try {
        const payload = verifyAccessToken(authHeader.split(' ')[1]);
        if (!source) {
          orgId = payload.organisationId ?? undefined;
          userId = payload.userId;
          isPlatformUser = isPlatformRole(payload.role);
          source = 'web';
        } else if (!userId && payload.userId) {
          userId = payload.userId;
        }
      } catch {
        // Expired/invalid JWT is ignored if device token already authenticated the agent
      }
    }

    if (!source || (!orgId && !isPlatformUser)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    if (source === 'agent' && orgId && userId && mongoose.Types.ObjectId.isValid(userId)) {
      await Attendance.updateOne(
        {
          organisationId: new mongoose.Types.ObjectId(orgId),
          userId: new mongoose.Types.ObjectId(userId),
          date: getIstDateString(),
        },
        { $set: { idleEpisodeStartedAt: null, idleEpisodeAlertSent: false } }
      );
    }

    let actorName: string | undefined;
    let actorEmail: string | undefined;
    if (userId) {
      const user = await User.findById(userId).select('name email').lean();
      if (user) {
        actorName = user.name;
        actorEmail = user.email;
      } else {
        const emp = await Employee.findById(userId).select('name first_name last_name email').lean();
        if (emp) {
          actorName = emp.name || [emp.first_name, emp.last_name].filter(Boolean).join(' ').trim();
          actorEmail = emp.email;
        }
      }
    }

    const ip = extractClientIp(req);
    void logAuditEvent({
      organisationId: orgId,
      userId,
      actorName: actorName || computerName || 'User',
      actorEmail,
      action: 'AUTH_LOGOUT',
      category: isPlatformUser ? 'platform' : 'authentication',
      severity: 'info',
      resourceType: 'User',
      resourceId: userId || computerId,
      description: `User logged out from ${source} (${reason})`,
      details: {
        source,
        reason,
        ip,
        ...(computerId ? { computerId, computerName } : {}),
      },
      req,
    });

    res.json({
      success: true,
      message: 'Logged out.',
    });
  } catch (error) {
    logger.error(`Logout error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to record logout.',
      errorCode: 'LOGOUT_FAILED',
    });
  }
});

// GET /me
authRouter.get('/me', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.user?.userId).select('-password -previewPassword');
    if (!user || (!isPlatformRole(user.role) && (!user.passwordHash || !user.organisationId))) {
      if (user) {
        const userNormStatus = String(user.status || '').trim().toLowerCase();
        const userAllowed =
          user.isActive !== false &&
          (userNormStatus === 'active' ||
            userNormStatus === 'approved' ||
            (userNormStatus === '' && user.isActive === true));
        if (!userAllowed) {
          res.status(403).json({
            success: false,
            message: 'Your account is suspended or inactive. Please contact your administrator.',
            errorCode: 'ACCOUNT_INACTIVE',
          });
          return;
        }
      }
      const employee = await Employee.findById(req.user?.userId).select('-password -passwordHash -previewPassword').lean();
      if (!employee) {
        res.status(404).json({
          success: false,
          message: 'User not found.',
          errorCode: 'USER_NOT_FOUND',
        });
        return;
      }

      const empOrg = await Organisation.findOne({
        $or: [{ org_id: employee.org_id }, { slug: String(employee.org_id || '').toLowerCase() }],
      });
      if (!empOrg || empOrg.status === 'suspended') {
        res.status(403).json({
          success: false,
          message: 'Organisation is suspended or unavailable.',
          errorCode: 'ORGANISATION_SUSPENDED',
        });
        return;
      }

      const roleDoc = employee.role_id ? await Role.findById(employee.role_id).lean() : null;
      const rawRoleName = String(
        roleDoc?.name || (roleDoc as any)?.role_name || req.user?.role || 'employee'
      ).trim();
      const resolvedRoleName = isPlatformRole(rawRoleName) ? 'employee' : rawRoleName;

      const managerScope = empOrg.settings?.managerScope === 'all' ? 'all' : 'team';
      const rolePermsInput = [
        ...(roleDoc?.permissions || []),
        ...((roleDoc?.CrmPermissions as string[] | undefined) || []),
      ];
      const basePerms = resolveEffectivePermissions(resolvedRoleName, rolePermsInput, managerScope);
      const extraPerms = sanitizeTenantPermissions(employee.additional_permissions);
      const blockedSet = new Set<string>([
        ...(employee.blocked_permissions || []),
        ...sanitizeTenantPermissions(employee.blocked_permissions),
      ]);
      const finalPermissions = Array.from(new Set<Permission>([...basePerms, ...extraPerms])).filter(
        (p) => !blockedSet.has(p)
      );
      const displayName =
        employee.name ||
        [employee.first_name, employee.last_name].filter(Boolean).join(' ').trim() ||
        employee.email;

      res.json({
        success: true,
        data: {
          user: {
            id: employee._id,
            emp_id: employee.emp_id,
            name: displayName,
            first_name: employee.first_name,
            last_name: employee.last_name,
            email: employee.email,
            role: resolvedRoleName,
            status: employee.status,
            mustChangePassword: Boolean(user?.mustChangePassword),
            permissions: finalPermissions,
            createdAt: employee.created_at,
          },
          organisation: normalizeOrganisationDoc(empOrg),
          role: resolvedRoleName,
          permissions: finalPermissions,
        },
      });
      return;
    }

    if (isPlatformRole(user.role)) {
      const permissions = resolveEffectivePermissions(user.role);
      res.json({
        success: true,
        data: {
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            department: user.department,
            designation: user.designation,
            status: user.status,
            mustChangePassword: Boolean(user.mustChangePassword),
            permissions,
            createdAt: user.createdAt,
          },
          organisation: null,
          role: user.role,
          permissions,
        },
      });
      return;
    }

    const organisation = await Organisation.findById(user.organisationId);
    if (!organisation) {
      res.status(404).json({
        success: false,
        message: 'Organisation not found.',
        errorCode: 'ORGANISATION_NOT_FOUND',
      });
      return;
    }

    const permissions = await resolveRequestPermissions(req);

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          designation: user.designation,
          status: user.status,
          mustChangePassword: Boolean(user.mustChangePassword),
          permissions,
          createdAt: user.createdAt,
        },
        organisation: normalizeOrganisationDoc(organisation),
        role: user.role,
        permissions,
      },
    });
  } catch (error) {
    logger.error(`Error in /auth/me: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve profile.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80, 'Full name must be at most 80 characters').optional(),
    department: z.string().trim().max(80).optional(),
    designation: z.string().trim().max(80).optional(),
  })
  .strict();

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128),
  })
  .strict();

// PATCH /me - Update authenticated user's own allowed profile fields
authRouter.patch('/me', authenticateUser, tenantGuard, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Invalid profile update payload.',
        errors: parsed.error.format(),
        errorCode: 'VALIDATION_ERROR',
      });
      return;
    }

    const user = await User.findOne({
      _id: req.user?.userId,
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

    const { name, department, designation } = parsed.data;
    const updatedFields: string[] = [];
    if (name !== undefined) {
      user.name = name;
      updatedFields.push('name');
    }
    if (department !== undefined) {
      user.department = department;
      updatedFields.push('department');
    }
    if (designation !== undefined) {
      user.designation = designation;
      updatedFields.push('designation');
    }

    await user.save();

    logAuditEvent({
      organisationId: user.organisationId ?? undefined,
      userId: user._id,
      actorName: user.name,
      actorEmail: user.email,
      action: 'AUTH_PROFILE_UPDATED',
      category: 'authentication',
      severity: 'info',
      resourceType: 'User',
      resourceId: user._id.toString(),
      description: `User ${user.email} updated own profile (${updatedFields.join(', ') || 'no changes'})`,
      details: { updatedFields },
      req,
    });

    res.json({
      success: true,
      message: 'Profile updated successfully.',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          designation: user.designation,
          status: user.status,
          createdAt: user.createdAt,
        },
      },
    });
  } catch (error) {
    logger.error(`Error in PATCH /auth/me: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to update profile.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /change-password - Super Admin or Organisation Admin changes their own password
authRouter.post(
  '/change-password',
  authRateLimiter,
  authenticateUser,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const callerRole = (req.user?.role || '').trim();
      const isSuperAdmin = isPlatformRole(callerRole);
      const isOrgAdmin = callerRole.toLowerCase() === 'admin';

      if (!isSuperAdmin && !isOrgAdmin) {
        res.status(403).json({
          success: false,
          message: 'Forbidden. Only administrators can change their own password.',
          errorCode: 'INSUFFICIENT_PERMISSIONS',
        });
        return;
      }

      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid password change payload.',
          errors: parsed.error.format(),
          errorCode: 'VALIDATION_ERROR',
        });
        return;
      }

      const { currentPassword, newPassword } = parsed.data;
      if (currentPassword === newPassword) {
        res.status(400).json({
          success: false,
          message: 'New password must be different from your current password.',
          errorCode: 'PASSWORD_UNCHANGED',
        });
        return;
      }

      if (isSuperAdmin) {
        const superUser = await User.findOne({
          _id: req.user?.userId,
          role: PLATFORM_ROLE,
        });
        if (!superUser) {
          res.status(404).json({
            success: false,
            message: 'User not found.',
            errorCode: 'USER_NOT_FOUND',
          });
          return;
        }

        const isCurrentValid = await superUser.comparePassword(currentPassword);
        if (!isCurrentValid) {
          res.status(400).json({
            success: false,
            message: 'Current password is incorrect.',
            errorCode: 'INVALID_CURRENT_PASSWORD',
          });
          return;
        }

        superUser.passwordHash = await hashPassword(newPassword);
        superUser.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
        superUser.mustChangePassword = false;
        await superUser.save();

        const tokens = generateTokenPair({
          userId: superUser._id.toString(),
          organisationId: null,
          role: superUser.role,
          email: superUser.email,
        });

        logAuditEvent({
          userId: superUser._id,
          actorName: superUser.name,
          actorEmail: superUser.email,
          action: 'AUTH_PASSWORD_CHANGED',
          category: 'platform',
          severity: 'info',
          resourceType: 'User',
          resourceId: superUser._id.toString(),
          description: `Platform super_admin ${superUser.email} changed their password`,
          req,
        });

        res.json({
          success: true,
          message: 'Password changed successfully.',
          data: { tokens },
        });
        return;
      }

      if (!req.organisationId) {
        res.status(403).json({
          success: false,
          message: 'Tenant access boundary violation. Missing organisation context.',
          errorCode: 'TENANT_CONTEXT_MISSING',
        });
        return;
      }

      const user = await User.findOne({
        _id: req.user?.userId,
        organisationId: req.organisationId,
      });
      if (!user) {
        const employee = await Employee.findById(req.user?.userId);
        if (!employee) {
          res.status(404).json({
            success: false,
            message: 'User not found.',
            errorCode: 'USER_NOT_FOUND',
          });
          return;
        }
        const isCurrentValid = await employee.comparePassword(currentPassword);
        if (!isCurrentValid) {
          res.status(400).json({
            success: false,
            message: 'Current password is incorrect.',
            errorCode: 'INVALID_CURRENT_PASSWORD',
          });
          return;
        }
        const newHash = await hashPassword(newPassword);
        const now = new Date(Math.floor(Date.now() / 1000) * 1000);
        await Employee.updateOne(
          { _id: employee._id },
          { $set: { password: newHash, passwordChangedAt: now } }
        );
        await User.updateOne(
          { _id: employee._id },
          { $set: { passwordHash: newHash, passwordChangedAt: now, mustChangePassword: false } }
        );

        const tokens = generateTokenPair({
          userId: employee._id.toString(),
          organisationId: req.organisationId,
          role: req.user?.role || 'admin',
          email: employee.email,
        });

        logAuditEvent({
          organisationId: req.organisationId,
          userId: employee._id as any,
          actorName: employee.name || employee.email,
          actorEmail: employee.email,
          action: 'AUTH_PASSWORD_CHANGED',
          category: 'authentication',
          severity: 'info',
          resourceType: 'Employee',
          resourceId: employee._id.toString(),
          description: `User ${employee.email} changed their password`,
          req,
        });

        res.json({
          success: true,
          message: 'Password changed successfully.',
          data: { tokens },
        });
        return;
      }

      const isCurrentValid = await user.comparePassword(currentPassword);
      if (!isCurrentValid) {
        res.status(400).json({
          success: false,
          message: 'Current password is incorrect.',
          errorCode: 'INVALID_CURRENT_PASSWORD',
        });
        return;
      }

      user.passwordHash = await hashPassword(newPassword);
      user.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
      user.mustChangePassword = false;
      await user.save();

      const tokens = generateTokenPair({
        userId: user._id.toString(),
        organisationId: user.organisationId ? user.organisationId.toString() : null,
        role: user.role,
        email: user.email,
      });

      logAuditEvent({
        organisationId: user.organisationId ?? undefined,
        userId: user._id,
        actorName: user.name,
        actorEmail: user.email,
        action: 'AUTH_PASSWORD_CHANGED',
        category: 'authentication',
        severity: 'info',
        resourceType: 'User',
        resourceId: user._id.toString(),
        description: `User ${user.email} changed their password`,
        req,
      });

      res.json({
        success: true,
        message: 'Password changed successfully.',
        data: { tokens },
      });
    } catch (error) {
      logger.error(`Error in POST /auth/change-password: ${(error as Error).message}`);
      res.status(500).json({
        success: false,
        message: 'Failed to change password.',
        errorCode: 'INTERNAL_ERROR',
      });
    }
  }
);

// POST /refresh
authRouter.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({
        success: false,
        message: 'Missing refresh token.',
        errorCode: 'TOKEN_MISSING',
      });
      return;
    }

    const payload = verifyRefreshToken(refreshToken);
    const sessionCheck = await checkUserSessionValidity(payload.userId, (payload as any).iat);
    if (!sessionCheck.valid) {
      res.status(401).json({
        success: false,
        message: sessionCheck.reason || 'Invalid session or deactivated user.',
        errorCode: 'USER_INVALID',
      });
      return;
    }
    const user = await User.findById(payload.userId);
    if (!user || (!isPlatformRole(user.role) && (!user.passwordHash || !user.organisationId))) {
      if (user) {
        const userNormStatus = String(user.status || '').trim().toLowerCase();
        const userAllowed =
          user.isActive !== false &&
          (userNormStatus === 'active' ||
            userNormStatus === 'approved' ||
            (userNormStatus === '' && user.isActive === true));
        if (!userAllowed) {
          res.status(401).json({
            success: false,
            message: 'Invalid session or deactivated user.',
            errorCode: 'USER_INVALID',
          });
          return;
        }
      }
      const employee = await Employee.findById(payload.userId);
      const empStatus = String(employee?.status || '').trim().toLowerCase();
      if (!employee || (empStatus !== 'active' && empStatus !== 'approved')) {
        res.status(401).json({
          success: false,
          message: 'Invalid session or deactivated user.',
          errorCode: 'USER_INVALID',
        });
        return;
      }
      const empOrg = await Organisation.findOne({
        $or: [{ org_id: employee.org_id }, { slug: String(employee.org_id || '').toLowerCase() }],
      });
      if (!empOrg || empOrg.status === 'suspended') {
        res.status(403).json({
          success: false,
          message: 'Organisation is suspended or unavailable.',
          errorCode: 'ORGANISATION_SUSPENDED',
        });
        return;
      }
      const roleDoc = employee.role_id ? await Role.findById(employee.role_id).lean() : null;
      const rawRoleName = String(roleDoc?.name || (roleDoc as any)?.role_name || 'employee').trim();
      const resolvedRoleName = isPlatformRole(rawRoleName) ? 'employee' : rawRoleName;
      const tokens = generateTokenPair({
        userId: employee._id.toString(),
        organisationId: empOrg._id.toString(),
        role: resolvedRoleName,
        email: employee.email,
      });
      res.json({
        success: true,
        message: 'Tokens refreshed successfully.',
        data: { tokens },
      });
      return;
    }

    if (user.status !== 'active') {
      res.status(401).json({
        success: false,
        message: 'Invalid session or deactivated user.',
        errorCode: 'USER_INVALID',
      });
      return;
    }

    const tokens = generateTokenPair({
      userId: user._id.toString(),
      organisationId: user.organisationId ? user.organisationId.toString() : null,
      role: user.role,
      email: user.email,
    });

    res.json({
      success: true,
      message: 'Tokens refreshed successfully.',
      data: { tokens },
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      message: 'Invalid or expired refresh token.',
      errorCode: 'REFRESH_TOKEN_INVALID',
    });
  }
});
