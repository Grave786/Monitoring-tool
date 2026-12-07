import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { hashPassword, generateTokenPair, verifyRefreshToken } from '../utils/auth.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { authRateLimiter } from '../middlewares/rateLimiter.js';
import { logAuditEvent } from '../utils/auditLogger.js';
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

// POST /register-org
authRouter.post('/register-org', authRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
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

    // Check if organization slug is already in use
    const existingOrg = await Organisation.findOne({ slug: organisationSlug.toLowerCase() });
    if (existingOrg) {
      res.status(409).json({
        success: false,
        message: `Organisation slug '${organisationSlug}' is already registered. Please choose another identifier.`,
        errorCode: 'SLUG_ALREADY_EXISTS',
      });
      return;
    }

    // Create Organisation
    const organisation = await Organisation.create({
      name: organisationName,
      slug: organisationSlug.toLowerCase(),
      plan,
      status: 'active',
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
        },
        organisation: {
          id: organisation._id,
          name: organisation.name,
          slug: organisation.slug,
          plan: organisation.plan,
          settings: organisation.settings,
        },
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
    if (organisationSlug) {
      const org = await Organisation.findOne({ slug: organisationSlug.toLowerCase(), status: 'active' });
      if (!org) {
        res.status(404).json({
          success: false,
          message: `Organisation '${organisationSlug}' not found or inactive.`,
          errorCode: 'ORGANISATION_NOT_FOUND',
        });
        return;
      }
      targetOrgId = org._id;
    }

    const query: Record<string, unknown> = { email: email.toLowerCase() };
    if (targetOrgId) {
      query.organisationId = targetOrgId;
    }

    const user = await User.findOne(query);
    if (!user) {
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

    if (user.status !== 'active') {
      logAuditEvent({
        organisationId: user.organisationId,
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

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      logAuditEvent({
        organisationId: user.organisationId,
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

    // Fetch user's organisation
    const organisation = await Organisation.findById(user.organisationId);
    if (!organisation || organisation.status !== 'active') {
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

    logAuditEvent({
      organisationId: user.organisationId,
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
        },
        organisation: {
          id: organisation._id,
          name: organisation.name,
          slug: organisation.slug,
          plan: organisation.plan,
          settings: organisation.settings,
        },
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

// GET /me
authRouter.get('/me', authenticateUser, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.user?.userId).select('-passwordHash');
    if (!user) {
      res.status(404).json({
        success: false,
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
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
          createdAt: user.createdAt,
        },
        organisation: {
          id: organisation._id,
          name: organisation.name,
          slug: organisation.slug,
          plan: organisation.plan,
          settings: organisation.settings,
          status: organisation.status,
        },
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
    const user = await User.findById(payload.userId);
    if (!user || user.status !== 'active') {
      res.status(401).json({
        success: false,
        message: 'Invalid session or deactivated user.',
        errorCode: 'USER_INVALID',
      });
      return;
    }

    const tokens = generateTokenPair({
      userId: user._id.toString(),
      organisationId: user.organisationId.toString(),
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
