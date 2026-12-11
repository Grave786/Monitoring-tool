import crypto from 'crypto';
import mongoose from 'mongoose';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Organisation, normalizeOrganisationDoc } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { Computer } from '../models/Computer.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { requireSuperAdmin } from '../middlewares/rbac.middleware.js';
import { createRateLimiter } from '../middlewares/rateLimiter.js';
import { PLATFORM_ROLE } from '../config/roles.js';
import { hashPassword } from '../utils/auth.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { getIstDateString, parseIstDateRange, escapeRegex } from '../utils/istTime.js';
import { logger } from '../utils/logger.js';

export const platformRouter = Router();

platformRouter.use(authenticateUser);
platformRouter.use(requireSuperAdmin);

const platformWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  name: 'platform_writes',
  message: 'Too many platform write requests. Please slow down.',
  logSecurityAudit: true,
});

function generateStrongTempPassword(length: number = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

const PLAN_DEFAULT_LIMITS: Record<'starter' | 'business' | 'enterprise', { maxUsers: number; maxDevices: number }> = {
  starter: { maxUsers: 25, maxDevices: 25 },
  business: { maxUsers: 100, maxDevices: 100 },
  enterprise: { maxUsers: 500, maxDevices: 500 },
};

// 1. GET /api/v1/platform/overview
platformRouter.get('/overview', async (_req: Request, res: Response): Promise<void> => {
  try {
    const todayIst = getIstDateString();
    const todayStart = new Date(`${todayIst}T00:00:00.000+05:30`);
    const thirtyDaysAgo = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const [
      totalTenants,
      activeTenants,
      suspendedTenants,
      trialTenants,
      newTenantsLast30Days,
      totalUsers,
      activeEmployees,
      totalDevices,
      onlineDevices,
      orgs,
      userCountsAgg,
      deviceCountsAgg,
    ] = await Promise.all([
      Organisation.countDocuments(),
      Organisation.countDocuments({ $or: [{ status: 'active' }, { status: { $exists: false } }] }),
      Organisation.countDocuments({ status: 'suspended' }),
      Organisation.countDocuments({ status: 'trial' }),
      Organisation.countDocuments({ $or: [{ created_at: { $gte: thirtyDaysAgo } }, { createdAt: { $gte: thirtyDaysAgo } }] }),
      User.countDocuments({ role: { $ne: PLATFORM_ROLE } }),
      User.countDocuments({ role: { $ne: PLATFORM_ROLE }, status: 'active' }),
      Computer.countDocuments(),
      Computer.countDocuments({ lastHeartbeatAt: { $gte: fiveMinutesAgo } }),
      Organisation.find()
        .select('org_name name org_id slug location org_type admin_id plan status limits created_at createdAt updated_at updatedAt')
        .lean(),
      User.aggregate([
        { $match: { role: { $ne: PLATFORM_ROLE }, organisationId: { $ne: null } } },
        { $group: { _id: '$organisationId', count: { $sum: 1 } } },
      ]),
      Computer.aggregate([
        { $group: { _id: '$organisationId', count: { $sum: 1 } } },
      ]),
    ]);

    const userCountMap = new Map<string, number>();
    for (const row of userCountsAgg) {
      userCountMap.set(String(row._id), row.count);
    }
    const deviceCountMap = new Map<string, number>();
    for (const row of deviceCountsAgg) {
      deviceCountMap.set(String(row._id), row.count);
    }

    const enriched = orgs
      .map((org) => {
        const norm = normalizeOrganisationDoc(org);
        const usersCount = userCountMap.get(norm.id) || 0;
        const devicesCount = deviceCountMap.get(norm.id) || 0;
        return {
          id: norm.id,
          org_id: norm.org_id,
          org_name: norm.org_name,
          location: norm.location,
          org_type: norm.org_type,
          admin_id: norm.admin_id,
          name: norm.org_name,
          slug: norm.slug,
          plan: norm.plan,
          status: norm.status,
          limits: norm.limits,
          counts: { users: usersCount, devices: devicesCount },
          created_at: norm.created_at,
          updated_at: norm.updated_at,
          createdAt: norm.created_at,
        };
      })
      .sort((a, b) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return tb - ta;
      });

    const recentTenants = enriched.slice(0, 5);
    const tenantsNearLimits = enriched
      .filter((t) => t.counts.users / t.limits.maxUsers >= 0.8 || t.counts.devices / t.limits.maxDevices >= 0.8)
      .slice(0, 10);

    res.json({
      success: true,
      data: {
        totals: {
          tenants: totalTenants,
          activeTenants,
          suspendedTenants,
          trialTenants,
          newTenantsLast30Days,
          totalUsers,
          activeEmployees,
          pairedDevices: totalDevices,
          devicesOnlineLast5m: onlineDevices,
        },
        recentTenants,
        tenantsNearLimits,
      },
    });
  } catch (error) {
    logger.error(`Platform overview error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to load platform overview.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// 2. GET /api/v1/platform/tenants
const tenantsQuerySchema = z.object({
  search: z.string().optional(),
  status: z.enum(['active', 'suspended', 'trial']).optional(),
  plan: z.enum(['starter', 'business', 'enterprise']).optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
  sort: z.enum(['org_name', 'name', 'created_at', 'createdAt', 'plan', 'status', 'users', 'devices']).default('created_at'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

platformRouter.get('/tenants', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = tenantsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid tenant filter parameters.',
        errors: parsed.error.format(),
      });
      return;
    }

    const { search, status, plan, page, pageSize, sort, sortDir } = parsed.data;
    const andClauses: Record<string, unknown>[] = [];
    if (status === 'active') {
      andClauses.push({ $or: [{ status: 'active' }, { status: { $exists: false } }] });
    } else if (status) {
      andClauses.push({ status });
    }
    if (plan) andClauses.push({ plan });
    if (search && search.trim()) {
      const safe = { $regex: escapeRegex(search.trim()), $options: 'i' };
      andClauses.push({
        $or: [
          { org_name: safe },
          { name: safe },
          { org_id: safe },
          { slug: safe },
          { location: safe },
          { org_type: safe },
          { domain: safe },
        ],
      });
    }
    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [orgs, userCountsAgg, deviceCountsAgg, lastAdminLoginAgg] = await Promise.all([
      Organisation.find(filter)
        .select('org_name name org_id slug location org_type admin_id domain plan status limits created_at createdAt updated_at updatedAt')
        .lean(),
      User.aggregate([
        { $match: { role: { $ne: PLATFORM_ROLE }, organisationId: { $ne: null } } },
        { $group: { _id: '$organisationId', count: { $sum: 1 } } },
      ]),
      Computer.aggregate([{ $group: { _id: '$organisationId', count: { $sum: 1 } } }]),
      User.aggregate([
        { $match: { role: 'admin', organisationId: { $ne: null }, lastLoginAt: { $ne: null } } },
        { $group: { _id: '$organisationId', lastLoginAt: { $max: '$lastLoginAt' } } },
      ]),
    ]);

    const userCountMap = new Map<string, number>();
    userCountsAgg.forEach((r) => userCountMap.set(String(r._id), r.count));
    const deviceCountMap = new Map<string, number>();
    deviceCountsAgg.forEach((r) => deviceCountMap.set(String(r._id), r.count));
    const adminLoginMap = new Map<string, Date>();
    lastAdminLoginAgg.forEach((r) => adminLoginMap.set(String(r._id), r.lastLoginAt));

    const rows = orgs.map((org) => {
      const norm = normalizeOrganisationDoc(org);
      return {
        id: norm.id,
        org_id: norm.org_id,
        org_name: norm.org_name,
        location: norm.location,
        org_type: norm.org_type,
        admin_id: norm.admin_id,
        name: norm.org_name,
        slug: norm.slug,
        domain: norm.domain,
        plan: norm.plan,
        status: norm.status,
        limits: norm.limits,
        counts: {
          users: userCountMap.get(norm.id) || 0,
          devices: deviceCountMap.get(norm.id) || 0,
        },
        created_at: norm.created_at,
        updated_at: norm.updated_at,
        createdAt: norm.created_at,
        lastAdminLoginAt: adminLoginMap.get(norm.id) || null,
      };
    });

    rows.sort((a, b) => {
      let cmp = 0;
      switch (sort) {
        case 'org_name':
        case 'name':
          cmp = (a.org_name || '').localeCompare(b.org_name || '');
          break;
        case 'plan':
          cmp = (a.plan || '').localeCompare(b.plan || '');
          break;
        case 'status':
          cmp = (a.status || '').localeCompare(b.status || '');
          break;
        case 'users':
          cmp = a.counts.users - b.counts.users;
          break;
        case 'devices':
          cmp = a.counts.devices - b.counts.devices;
          break;
        case 'created_at':
        case 'createdAt':
        default: {
          const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
          const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
          cmp = ta - tb;
          break;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const total = rows.length;
    const paged = rows.slice((page - 1) * pageSize, page * pageSize);

    res.json({
      success: true,
      data: paged,
      pagination: {
        total,
        page,
        limit: pageSize,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasMore: page * pageSize < total,
      },
    });
  } catch (error) {
    logger.error(`Platform tenants list error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve tenants.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// 3. POST /api/v1/platform/tenants
const createTenantSchema = z
  .object({
    org_name: z.string().trim().min(2).max(150).optional(),
    name: z.string().trim().min(2).max(150).optional(),
    org_id: z.string().trim().min(2).max(80).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(50)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
      .optional(),
    location: z.string().trim().max(120).optional(),
    org_type: z.string().trim().max(80).optional(),
    domain: z.string().trim().optional(),
    plan: z.enum(['starter', 'business', 'enterprise']).default('starter'),
    limits: z
      .object({
        maxUsers: z.number().int().min(1).max(100000),
        maxDevices: z.number().int().min(1).max(100000),
      })
      .optional(),
    admin: z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().toLowerCase().email(),
    }),
    tempPassword: z.string().min(8).max(128).optional(),
  })
  .refine((d) => Boolean(d.org_name || d.name), { message: 'Organisation name (org_name) is required.' })
  .refine((d) => Boolean(d.org_id || d.slug), { message: 'Organisation identifier (org_id) is required.' });

platformRouter.post('/tenants', platformWriteRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { org_name, name, org_id, slug, location, org_type, domain, plan, limits, admin, tempPassword } = parsed.data;
    const resolvedName = (org_name || name || '').trim();
    const resolvedOrgId = (org_id || slug || '').trim();
    const normalizedSlug = (slug || resolvedOrgId).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const normalizedEmail = admin.email.toLowerCase();

    const emailRegex = new RegExp(`^${escapeRegex(normalizedEmail)}$`, 'i');
    const [existingSlug, existingUserEmail, existingEmployeeEmail] = await Promise.all([
      Organisation.findOne({ $or: [{ slug: normalizedSlug }, { org_id: resolvedOrgId }] }).select('_id').lean(),
      User.findOne({ email: emailRegex }).select('_id').lean(),
      Employee.findOne({ email: emailRegex }).select('_id').lean(),
    ]);
    const existingEmail = existingUserEmail || existingEmployeeEmail;

    if (existingSlug) {
      res.status(409).json({
        success: false,
        message: `Organisation identifier '${resolvedOrgId}' is already in use.`,
        errorCode: 'SLUG_ALREADY_EXISTS',
      });
      return;
    }
    if (existingEmail) {
      res.status(409).json({
        success: false,
        message: `Email '${normalizedEmail}' is already registered.`,
        errorCode: 'EMAIL_ALREADY_EXISTS',
      });
      return;
    }

    const effectiveTempPassword = tempPassword || generateStrongTempPassword();
    const passwordHash = await hashPassword(effectiveTempPassword);
    const effectiveLimits = limits || PLAN_DEFAULT_LIMITS[plan];

    let createdOrgId: mongoose.Types.ObjectId | null = null;
    let createdAdminId: mongoose.Types.ObjectId | null = null;

    const createDocs = async (session?: mongoose.ClientSession) => {
      const orgObjectId = new mongoose.Types.ObjectId();
      const adminObjectId = new mongoose.Types.ObjectId();
      const nowTs = new Date();

      const [org] = await Organisation.create(
        [
          {
            _id: orgObjectId,
            org_name: resolvedName,
            org_id: resolvedOrgId,
            location: location || undefined,
            org_type: org_type || undefined,
            admin_id: adminObjectId,
            created_at: nowTs,
            updated_at: nowTs,
            name: resolvedName,
            slug: normalizedSlug,
            domain: domain || undefined,
            plan,
            status: 'active',
            limits: effectiveLimits,
            settings: {
              defaultMonitoringLevel: 'level_1',
              screenshotIntervalSeconds: 300,
              dataRetentionDays: 90,
              idleThresholdSeconds: 180,
              shiftStart: '10:00',
              shiftEnd: '19:00',
              lateAfter: '10:10',
              earlyBefore: '18:55',
              managerScope: 'team',
            },
          },
        ],
        session ? { session } : undefined
      );

      const [adminUser] = await User.create(
        [
          {
            _id: adminObjectId,
            organisationId: orgObjectId,
            name: admin.fullName,
            email: normalizedEmail,
            passwordHash,
            role: 'admin',
            status: 'active',
            department: 'Executive',
            designation: 'Tenant Administrator',
            mustChangePassword: true,
            createdBy: req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : undefined,
          },
        ],
        session ? { session } : undefined
      );

      createdOrgId = org._id as mongoose.Types.ObjectId;
      createdAdminId = adminUser._id as mongoose.Types.ObjectId;
      return { org, adminUser };
    };

    let result: { org: any; adminUser: any } | null = null;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        result = await createDocs(session);
      });
    } catch (txErr: any) {
      // Fallback for standalone MongoDB instances that do not support transactions
      const msg = String(txErr?.message || '');
      if (msg.includes('Transaction') || txErr?.code === 20) {
        try {
          result = await createDocs(undefined);
        } catch (fallbackErr) {
          if (createdOrgId && !createdAdminId) {
            await Organisation.deleteOne({ _id: createdOrgId }).catch(() => undefined);
          }
          throw fallbackErr;
        }
      } else {
        throw txErr;
      }
    } finally {
      await session.endSession();
    }

    const createdOrg = result!.org;
    const createdAdmin = result!.adminUser;

    const normCreated = normalizeOrganisationDoc(createdOrg);

    void logAuditEvent({
      organisationId: createdOrg._id,
      userId: req.user?.userId,
      actorName: req.user?.email.split('@')[0] || 'Super Admin',
      actorEmail: req.user?.email,
      action: 'PLATFORM_TENANT_CREATED',
      category: 'platform',
      severity: 'info',
      resourceType: 'Organisation',
      resourceId: createdOrg._id.toString(),
      description: `Created tenant '${normCreated.org_name}' (${normCreated.org_id}) with admin ${createdAdmin.email}`,
      details: { plan, limits: effectiveLimits },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Tenant created successfully.',
      data: {
        tenant: normCreated,
        admin: {
          id: createdAdmin._id,
          name: createdAdmin.name,
          email: createdAdmin.email,
          role: createdAdmin.role,
          mustChangePassword: true,
        },
        temporaryPassword: effectiveTempPassword,
      },
    });
  } catch (error) {
    logger.error(`Platform create tenant error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to create tenant.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// 4. GET and PATCH /api/v1/platform/tenants/:id
platformRouter.get('/tenants/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid tenant ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const orgId = new mongoose.Types.ObjectId(id);
    const [org, userCount, deviceCount, adminCount, lastAdmin, recentAudit] = await Promise.all([
      Organisation.findById(orgId)
        .select('org_name name org_id slug location org_type admin_id domain plan status limits settings created_at createdAt updated_at updatedAt')
        .lean(),
      User.countDocuments({ organisationId: orgId, role: { $ne: PLATFORM_ROLE } }),
      Computer.countDocuments({ organisationId: orgId }),
      User.countDocuments({ organisationId: orgId, role: 'admin', status: 'active' }),
      User.findOne({ organisationId: orgId, role: 'admin', lastLoginAt: { $ne: null } })
        .sort({ lastLoginAt: -1 })
        .select('lastLoginAt')
        .lean(),
      AuditLog.find({ organisationId: orgId })
        .sort({ createdAt: -1 })
        .limit(15)
        .select('actorName actorEmail action category severity description createdAt')
        .lean(),
    ]);

    if (!org) {
      res.status(404).json({ success: false, message: 'Tenant not found.', errorCode: 'ORGANISATION_NOT_FOUND' });
      return;
    }

    const norm = normalizeOrganisationDoc(org);
    res.json({
      success: true,
      data: {
        ...norm,
        counts: {
          users: userCount,
          devices: deviceCount,
          activeAdmins: adminCount,
        },
        lastAdminLoginAt: lastAdmin?.lastLoginAt || null,
        createdAt: norm.created_at,
        updatedAt: norm.updated_at,
        recentAudit: recentAudit.map((a) => ({
          id: String(a._id),
          actorName: a.actorName,
          actorEmail: a.actorEmail,
          action: a.action,
          category: a.category,
          severity: a.severity,
          description: a.description,
          createdAt: a.createdAt,
        })),
      },
    });
  } catch (error) {
    logger.error(`Platform get tenant error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve tenant.', errorCode: 'INTERNAL_ERROR' });
  }
});

const updateTenantSchema = z.object({
  org_name: z.string().trim().min(2).max(150).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  location: z.string().trim().max(120).optional(),
  org_type: z.string().trim().max(80).optional(),
  domain: z.string().trim().optional(),
  plan: z.enum(['starter', 'business', 'enterprise']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  limits: z
    .object({
      maxUsers: z.number().int().min(1).max(100000).optional(),
      maxDevices: z.number().int().min(1).max(100000).optional(),
    })
    .optional(),
});

platformRouter.patch('/tenants/:id', platformWriteRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid tenant ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const parsed = updateTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const org = await Organisation.findById(id);
    if (!org) {
      res.status(404).json({ success: false, message: 'Tenant not found.', errorCode: 'ORGANISATION_NOT_FOUND' });
      return;
    }

    const prevStatus = org.status;
    if (parsed.data.org_name !== undefined || parsed.data.name !== undefined) {
      const nextName = (parsed.data.org_name ?? parsed.data.name)!;
      org.org_name = nextName;
      org.name = nextName;
    }
    if (parsed.data.location !== undefined) org.location = parsed.data.location;
    if (parsed.data.org_type !== undefined) org.org_type = parsed.data.org_type;
    if (parsed.data.domain !== undefined) org.domain = parsed.data.domain;
    if (parsed.data.plan !== undefined) org.plan = parsed.data.plan;
    if (parsed.data.status !== undefined) org.status = parsed.data.status;
    if (parsed.data.limits) {
      org.limits = {
        maxUsers: parsed.data.limits.maxUsers ?? org.limits?.maxUsers ?? 50,
        maxDevices: parsed.data.limits.maxDevices ?? org.limits?.maxDevices ?? 50,
      };
    }
    org.updated_at = new Date();

    await org.save();

    const norm = normalizeOrganisationDoc(org);
    const suspendedNow = prevStatus !== 'suspended' && org.status === 'suspended';
    void logAuditEvent({
      organisationId: org._id,
      userId: req.user?.userId,
      actorName: req.user?.email.split('@')[0] || 'Super Admin',
      actorEmail: req.user?.email,
      action: suspendedNow ? 'PLATFORM_TENANT_SUSPENDED' : 'PLATFORM_TENANT_UPDATED',
      category: 'platform',
      severity: suspendedNow ? 'warning' : 'info',
      resourceType: 'Organisation',
      resourceId: org._id.toString(),
      description: suspendedNow
        ? `Suspended tenant '${norm.org_name}' (${norm.org_id})`
        : `Updated tenant '${norm.org_name}' (${norm.org_id})`,
      details: { changedFields: Object.keys(parsed.data), status: org.status, plan: org.plan },
      req,
    });

    res.json({
      success: true,
      message: 'Tenant updated successfully.',
      data: norm,
    });
  } catch (error) {
    logger.error(`Platform update tenant error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to update tenant.', errorCode: 'INTERNAL_ERROR' });
  }
});

// 5. Tenant Admins
platformRouter.get('/tenants/:id/admins', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid tenant ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const admins = await User.find({ organisationId: id, role: 'admin' })
      .select('name email role status mustChangePassword lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: admins.map((a) => ({
        id: String(a._id),
        name: a.name,
        email: a.email,
        role: a.role,
        status: a.status,
        mustChangePassword: Boolean(a.mustChangePassword),
        lastLoginAt: a.lastLoginAt || null,
        createdAt: a.createdAt,
      })),
    });
  } catch (error) {
    logger.error(`Platform list tenant admins error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve tenant admins.', errorCode: 'INTERNAL_ERROR' });
  }
});

const createAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  tempPassword: z.string().min(8).max(128).optional(),
});

platformRouter.post('/tenants/:id/admins', platformWriteRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid tenant ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const parsed = createAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const org = await Organisation.findById(id).select('_id name limits').lean();
    if (!org) {
      res.status(404).json({ success: false, message: 'Tenant not found.', errorCode: 'ORGANISATION_NOT_FOUND' });
      return;
    }

    const currentUsers = await User.countDocuments({ organisationId: org._id });
    const maxUsers = org.limits?.maxUsers ?? 50;
    if (currentUsers >= maxUsers) {
      res.status(403).json({
        success: false,
        message: `User limit reached (${maxUsers}) for this tenant.`,
        errorCode: 'PLAN_LIMIT_REACHED',
      });
      return;
    }

    const { fullName, email, tempPassword } = parsed.data;
    const existing = await User.findOne({ organisationId: org._id, email }).select('_id').lean();
    if (existing) {
      res.status(409).json({
        success: false,
        message: `Admin '${email}' already exists in this organisation.`,
        errorCode: 'EMAIL_ALREADY_EXISTS',
      });
      return;
    }

    const effectiveTempPassword = tempPassword || generateStrongTempPassword();
    const passwordHash = await hashPassword(effectiveTempPassword);

    const created = await User.create({
      organisationId: org._id,
      name: fullName,
      email,
      passwordHash,
      role: 'admin',
      status: 'active',
      department: 'Executive',
      designation: 'Tenant Administrator',
      mustChangePassword: true,
      createdBy: req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : undefined,
    });

    void logAuditEvent({
      organisationId: org._id,
      userId: req.user?.userId,
      actorName: req.user?.email.split('@')[0] || 'Super Admin',
      actorEmail: req.user?.email,
      action: 'USER_CREATED',
      category: 'platform',
      severity: 'info',
      resourceType: 'User',
      resourceId: created._id.toString(),
      description: `Added tenant admin ${created.email} to '${org.name}'`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Tenant administrator created successfully.',
      data: {
        admin: {
          id: String(created._id),
          name: created.name,
          email: created.email,
          role: created.role,
          status: created.status,
          mustChangePassword: true,
        },
        temporaryPassword: effectiveTempPassword,
      },
    });
  } catch (error) {
    logger.error(`Platform add tenant admin error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to create tenant admin.', errorCode: 'INTERNAL_ERROR' });
  }
});

platformRouter.post(
  '/tenants/:id/admins/:userId/reset-password',
  platformWriteRateLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id, userId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(userId)) {
        res.status(400).json({ success: false, message: 'Invalid ID.', errorCode: 'INVALID_ID' });
        return;
      }

      const admin = await User.findOne({ _id: userId, organisationId: id, role: 'admin' });
      if (!admin) {
        res.status(404).json({ success: false, message: 'Tenant admin not found.', errorCode: 'USER_NOT_FOUND' });
        return;
      }

      const tempPassword = generateStrongTempPassword();
      admin.passwordHash = await hashPassword(tempPassword);
      admin.mustChangePassword = true;
      admin.passwordChangedAt = new Date();
      await admin.save();

      void logAuditEvent({
        organisationId: id,
        userId: req.user?.userId,
        actorName: req.user?.email.split('@')[0] || 'Super Admin',
        actorEmail: req.user?.email,
        action: 'USER_PASSWORD_RESET',
        category: 'platform',
        severity: 'warning',
        resourceType: 'User',
        resourceId: admin._id.toString(),
        description: `Platform reset password for tenant admin ${admin.email}`,
        req,
      });

      res.json({
        success: true,
        message: 'Temporary password generated.',
        data: { temporaryPassword: tempPassword },
      });
    } catch (error) {
      logger.error(`Platform reset tenant admin password error: ${(error as Error).message}`);
      res.status(500).json({ success: false, message: 'Failed to reset password.', errorCode: 'INTERNAL_ERROR' });
    }
  }
);

const toggleStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'suspended']),
});

platformRouter.patch(
  '/tenants/:id/admins/:userId',
  platformWriteRateLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id, userId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(userId)) {
        res.status(400).json({ success: false, message: 'Invalid ID.', errorCode: 'INVALID_ID' });
        return;
      }

      const parsed = toggleStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, message: 'Invalid status.', errors: parsed.error.format() });
        return;
      }

      const admin = await User.findOne({ _id: userId, organisationId: id, role: 'admin' });
      if (!admin) {
        res.status(404).json({ success: false, message: 'Tenant admin not found.', errorCode: 'USER_NOT_FOUND' });
        return;
      }

      if (parsed.data.status !== 'active') {
        const otherActiveAdmins = await User.countDocuments({
          organisationId: id,
          role: 'admin',
          status: 'active',
          _id: { $ne: admin._id },
        });
        if (otherActiveAdmins === 0) {
          res.status(400).json({
            success: false,
            message: 'A tenant must always keep at least one active administrator.',
            errorCode: 'LAST_ACTIVE_ADMIN',
          });
          return;
        }
      }

      admin.status = parsed.data.status;
      await admin.save();

      void logAuditEvent({
        organisationId: id,
        userId: req.user?.userId,
        actorName: req.user?.email.split('@')[0] || 'Super Admin',
        actorEmail: req.user?.email,
        action: 'USER_STATUS_CHANGED',
        category: 'platform',
        severity: 'warning',
        resourceType: 'User',
        resourceId: admin._id.toString(),
        description: `Changed tenant admin ${admin.email} status to ${admin.status}`,
        req,
      });

      res.json({
        success: true,
        message: 'Tenant admin status updated.',
        data: { id: String(admin._id), status: admin.status },
      });
    } catch (error) {
      logger.error(`Platform update tenant admin status error: ${(error as Error).message}`);
      res.status(500).json({ success: false, message: 'Failed to update admin status.', errorCode: 'INTERNAL_ERROR' });
    }
  }
);

// 7. Platform Admins
platformRouter.get('/admins', async (_req: Request, res: Response): Promise<void> => {
  try {
    const admins = await User.find({ role: PLATFORM_ROLE })
      .select('name email role status mustChangePassword lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: admins.map((a) => ({
        id: String(a._id),
        name: a.name,
        email: a.email,
        role: a.role,
        status: a.status,
        mustChangePassword: Boolean(a.mustChangePassword),
        lastLoginAt: a.lastLoginAt || null,
        createdAt: a.createdAt,
      })),
    });
  } catch (error) {
    logger.error(`Platform list admins error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve platform admins.', errorCode: 'INTERNAL_ERROR' });
  }
});

platformRouter.post('/admins', platformWriteRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { fullName, email, tempPassword } = parsed.data;
    const existing = await User.findOne({ email, role: PLATFORM_ROLE }).select('_id').lean();
    if (existing) {
      res.status(409).json({
        success: false,
        message: `Platform admin '${email}' already exists.`,
        errorCode: 'EMAIL_ALREADY_EXISTS',
      });
      return;
    }

    const effectiveTempPassword = tempPassword || generateStrongTempPassword();
    const passwordHash = await hashPassword(effectiveTempPassword);

    const created = await User.create({
      organisationId: null,
      name: fullName,
      email,
      passwordHash,
      role: PLATFORM_ROLE,
      status: 'active',
      mustChangePassword: true,
      createdBy: req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : undefined,
    });

    void logAuditEvent({
      userId: req.user?.userId,
      actorName: req.user?.email.split('@')[0] || 'Super Admin',
      actorEmail: req.user?.email,
      action: 'PLATFORM_SUPERADMIN_CREATED',
      category: 'platform',
      severity: 'warning',
      resourceType: 'User',
      resourceId: created._id.toString(),
      description: `Created platform super_admin ${created.email}`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Platform super admin created successfully.',
      data: {
        admin: {
          id: String(created._id),
          name: created.name,
          email: created.email,
          role: created.role,
          status: created.status,
          mustChangePassword: true,
        },
        temporaryPassword: effectiveTempPassword,
      },
    });
  } catch (error) {
    logger.error(`Platform create superadmin error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to create platform admin.', errorCode: 'INTERNAL_ERROR' });
  }
});

platformRouter.patch('/admins/:userId', platformWriteRateLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      res.status(400).json({ success: false, message: 'Invalid admin ID.', errorCode: 'INVALID_ID' });
      return;
    }

    const parsed = toggleStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid status.', errors: parsed.error.format() });
      return;
    }

    const target = await User.findOne({ _id: userId, role: PLATFORM_ROLE });
    if (!target) {
      res.status(404).json({ success: false, message: 'Platform admin not found.', errorCode: 'USER_NOT_FOUND' });
      return;
    }

    if (parsed.data.status !== 'active') {
      if (String(target._id) === String(req.user?.userId)) {
        res.status(400).json({
          success: false,
          message: 'You cannot deactivate your own super admin account.',
          errorCode: 'SELF_DEACTIVATE_FORBIDDEN',
        });
        return;
      }
      const otherActive = await User.countDocuments({
        role: PLATFORM_ROLE,
        status: 'active',
        _id: { $ne: target._id },
      });
      if (otherActive === 0) {
        res.status(400).json({
          success: false,
          message: 'At least one active platform super admin must remain.',
          errorCode: 'LAST_ACTIVE_SUPERADMIN',
        });
        return;
      }
    }

    target.status = parsed.data.status;
    await target.save();

    void logAuditEvent({
      userId: req.user?.userId,
      actorName: req.user?.email.split('@')[0] || 'Super Admin',
      actorEmail: req.user?.email,
      action: 'USER_STATUS_CHANGED',
      category: 'platform',
      severity: 'warning',
      resourceType: 'User',
      resourceId: target._id.toString(),
      description: `Changed platform super_admin ${target.email} status to ${target.status}`,
      req,
    });

    res.json({
      success: true,
      message: 'Platform admin status updated.',
      data: { id: String(target._id), status: target.status },
    });
  } catch (error) {
    logger.error(`Platform update admin error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to update platform admin.', errorCode: 'INTERNAL_ERROR' });
  }
});

// 8. GET /api/v1/platform/audit-logs
const platformAuditQuerySchema = z.object({
  tenant: z.string().optional(),
  action: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
});

const PLATFORM_AUDIT_ACTIONS = [
  'PLATFORM_SUPERADMIN_CREATED',
  'PLATFORM_SUPERADMIN_PASSWORD_RESET',
  'PLATFORM_TENANT_CREATED',
  'PLATFORM_TENANT_UPDATED',
  'PLATFORM_TENANT_SUSPENDED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_DELETED',
  'USER_ROLE_CHANGED',
  'USER_STATUS_CHANGED',
  'USER_PASSWORD_RESET',
  'ORGANISATION_UPDATED',
  'MONITORING_POLICY_CHANGED',
  'ROLE_CREATED',
  'ROLE_PERMISSIONS_CHANGED',
];

platformRouter.get('/audit-logs', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = platformAuditQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid audit log filter parameters.',
        errors: parsed.error.format(),
      });
      return;
    }

    const { tenant, action, from, to, search, page, pageSize } = parsed.data;
    const filter: Record<string, unknown> = {
      $or: [{ category: 'platform' }, { action: { $in: PLATFORM_AUDIT_ACTIONS } }],
    };

    if (tenant && mongoose.Types.ObjectId.isValid(tenant)) {
      filter.organisationId = new mongoose.Types.ObjectId(tenant);
    }
    if (action && action !== 'all') {
      filter.action = action;
    }
    if (from || to) {
      try {
        const range = parseIstDateRange(from, to, 90);
        filter.createdAt = { $gte: range.fromUtc, $lte: range.toUtc };
      } catch (rangeErr) {
        res.status(400).json({
          success: false,
          message: (rangeErr as Error).message,
          errorCode: 'INVALID_DATE_RANGE',
        });
        return;
      }
    }
    if (search && search.trim()) {
      const safe = { $regex: escapeRegex(search.trim()), $options: 'i' };
      filter.$and = [
        {
          $or: [
            { actorName: safe },
            { actorEmail: safe },
            { action: safe },
            { description: safe },
          ],
        },
      ];
    }

    const [total, logs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .populate('organisationId', 'org_name name org_id slug')
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .select('organisationId actorName actorEmail action category severity resourceType resourceId description createdAt')
        .lean(),
    ]);

    res.json({
      success: true,
      data: logs.map((l) => {
        const orgPop = l.organisationId as unknown as {
          _id?: unknown;
          org_name?: string;
          name?: string;
          org_id?: string;
          slug?: string;
        } | null;
        const tName = orgPop ? orgPop.org_name || orgPop.name || '' : '';
        const tSlug = orgPop ? orgPop.org_id || orgPop.slug || '' : '';
        return {
          id: String(l._id),
          tenant: orgPop && tName ? { id: String(orgPop._id), name: tName, slug: tSlug } : null,
          actorName: l.actorName,
          actorEmail: l.actorEmail || '',
          action: l.action,
          category: l.category,
          severity: l.severity,
          resourceType: l.resourceType,
          resourceId: l.resourceId || '',
          description: l.description,
          createdAt: l.createdAt,
        };
      }),
      pagination: {
        total,
        page,
        limit: pageSize,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasMore: page * pageSize < total,
      },
    });
  } catch (error) {
    logger.error(`Platform audit logs error: ${(error as Error).message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve platform audit logs.', errorCode: 'INTERNAL_ERROR' });
  }
});
