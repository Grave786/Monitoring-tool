import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Organisation, normalizeOrganisationDoc } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { getOrganisationMembers } from '../utils/orgMembers.js';
import { Computer } from '../models/Computer.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { getTenantRetentionStatus, purgeExpiredTenantData } from '../services/retention.service.js';
import { logger } from '../utils/logger.js';

export const organisationRouter = Router();

// Apply auth and tenantGuard to all organisation routes
organisationRouter.use(authenticateUser);
organisationRouter.use(tenantGuard);

// GET /api/v1/organisations/current
organisationRouter.get('/current', requirePermission('settings.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const org = await Organisation.findById(req.organisationId);
    if (!org) {
      res.status(404).json({
        success: false,
        message: 'Organisation not found.',
        errorCode: 'ORGANISATION_NOT_FOUND',
      });
      return;
    }

    res.json({
      success: true,
      data: normalizeOrganisationDoc(org),
    });
  } catch (error) {
    logger.error(`Error fetching organisation: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve organisation details.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

const updateSettingsSchema = z.object({
  org_name: z.string().min(2).max(150).optional(),
  name: z.string().min(2).max(150).optional(),
  location: z.string().max(120).optional(),
  org_type: z.string().max(80).optional(),
  domain: z.string().optional(),
  settings: z.object({
    defaultMonitoringLevel: z.enum(['level_1', 'level_2']).optional(),
    screenshotIntervalSeconds: z.number().min(30).max(3600).optional(),
    dataRetentionDays: z.number().min(7).max(365).optional(),
    idleThresholdSeconds: z.number().min(30).max(1800).optional(),
    idleAlertExtraMinutes: z.number().int().min(1).max(240).optional(),
    idleAlertRecipientIds: z.array(z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid user id')).optional(),
    shiftStart: z.string().regex(hhmmRegex, 'shiftStart must be 24-hour HH:mm').optional(),
    shiftEnd: z.string().regex(hhmmRegex, 'shiftEnd must be 24-hour HH:mm').optional(),
    lateAfter: z.string().regex(hhmmRegex, 'lateAfter must be 24-hour HH:mm').optional(),
    earlyBefore: z.string().regex(hhmmRegex, 'earlyBefore must be 24-hour HH:mm').optional(),
    lunchEnabled: z.boolean().optional(),
    lunchStart: z.string().regex(hhmmRegex, 'lunchStart must be 24-hour HH:mm').optional(),
    lunchEnd: z.string().regex(hhmmRegex, 'lunchEnd must be 24-hour HH:mm').optional(),
    workHours: z.object({
      startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      timezone: z.string().optional(),
    }).optional(),
  }).optional(),
});

// PATCH /api/v1/organisations/current - Admins only
organisationRouter.patch('/current', requirePermission('settings.update'), async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const org = await Organisation.findById(req.organisationId);
    if (!org) {
      res.status(404).json({
        success: false,
        message: 'Organisation not found.',
        errorCode: 'ORGANISATION_NOT_FOUND',
      });
      return;
    }

    if (parsed.data.org_name || parsed.data.name) {
      const nextName = parsed.data.org_name || parsed.data.name!;
      org.org_name = nextName;
      org.name = nextName;
    }
    if (parsed.data.location !== undefined) org.location = parsed.data.location;
    if (parsed.data.org_type !== undefined) org.org_type = parsed.data.org_type;
    if (parsed.data.domain !== undefined) org.domain = parsed.data.domain;
    org.updated_at = new Date();
    if (parsed.data.settings) {
      const nextShiftStart = parsed.data.settings.shiftStart ?? org.settings.shiftStart ?? '10:00';
      const nextLateAfter = parsed.data.settings.lateAfter ?? org.settings.lateAfter ?? '10:10';
      const nextEarlyBefore = parsed.data.settings.earlyBefore ?? org.settings.earlyBefore ?? '18:55';
      const nextShiftEnd = parsed.data.settings.shiftEnd ?? org.settings.shiftEnd ?? '19:00';
      const nextLunchEnabled = parsed.data.settings.lunchEnabled ?? Boolean(org.settings.lunchEnabled);
      const nextLunchStart = parsed.data.settings.lunchStart ?? org.settings.lunchStart ?? '13:00';
      const nextLunchEnd = parsed.data.settings.lunchEnd ?? org.settings.lunchEnd ?? '14:00';

      if (
        !(
          toMinutes(nextShiftStart) <= toMinutes(nextLateAfter) &&
          toMinutes(nextLateAfter) < toMinutes(nextEarlyBefore) &&
          toMinutes(nextEarlyBefore) <= toMinutes(nextShiftEnd)
        )
      ) {
        res.status(400).json({
          success: false,
          message: 'Invalid shift timings: must satisfy shiftStart <= lateAfter < earlyBefore <= shiftEnd (overnight shifts are not supported).',
          errorCode: 'INVALID_SHIFT_TIMINGS',
        });
        return;
      }

      if (nextLunchEnabled) {
        if (!hhmmRegex.test(nextLunchStart) || !hhmmRegex.test(nextLunchEnd)) {
          res.status(400).json({
            success: false,
            message: 'Lunch start and end times are required in 24-hour HH:mm format when lunch break is enabled.',
            errorCode: 'INVALID_LUNCH_WINDOW',
          });
          return;
        }
        const lunchStartMins = toMinutes(nextLunchStart);
        const lunchEndMins = toMinutes(nextLunchEnd);
        if (lunchStartMins >= lunchEndMins) {
          res.status(400).json({
            success: false,
            message: 'Lunch start time must be earlier than lunch end time on the same day.',
            errorCode: 'INVALID_LUNCH_WINDOW',
          });
          return;
        }
        if (lunchEndMins - lunchStartMins < 5) {
          res.status(400).json({
            success: false,
            message: 'Lunch break must be at least 5 minutes long.',
            errorCode: 'INVALID_LUNCH_WINDOW',
          });
          return;
        }
        if (lunchStartMins < toMinutes(nextShiftStart) || lunchEndMins > toMinutes(nextShiftEnd)) {
          res.status(400).json({
            success: false,
            message: 'Lunch break must fall inside the configured shift window.',
            errorCode: 'INVALID_LUNCH_WINDOW',
          });
          return;
        }
      }

      const existingSettings =
        typeof (org.settings as any)?.toObject === 'function'
          ? (org.settings as any).toObject()
          : { ...(org.settings || {}) };

      org.settings = {
        ...existingSettings,
        ...parsed.data.settings,
        shiftStart: nextShiftStart,
        shiftEnd: nextShiftEnd,
        lateAfter: nextLateAfter,
        earlyBefore: nextEarlyBefore,
        lunchEnabled: nextLunchEnabled,
        lunchStart: nextLunchStart,
        lunchEnd: nextLunchEnd,
        workHours: {
          ...(existingSettings.workHours || {}),
          ...(parsed.data.settings.workHours || {}),
        },
      };
      org.markModified('settings');
    }

    await org.save();

    const normOrg = normalizeOrganisationDoc(org);
    logAuditEvent({
      req,
      action: parsed.data.settings ? 'MONITORING_POLICY_CHANGED' : 'ORGANISATION_UPDATED',
      category: 'policy',
      severity: 'warning',
      resourceType: 'Organisation',
      resourceId: org._id.toString(),
      description: `Updated organisation compliance policies and settings for '${normOrg.org_name}'`,
      details: {
        defaultLevel: parsed.data.settings?.defaultMonitoringLevel,
        screenshotInterval: parsed.data.settings?.screenshotIntervalSeconds,
        retentionDays: parsed.data.settings?.dataRetentionDays,
      },
    });

    res.json({
      success: true,
      message: 'Organisation settings updated successfully.',
      data: normOrg,
    });
  } catch (error) {
    logger.error(`Error updating organisation: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to update organisation settings.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/organisations/stats
organisationRouter.get('/stats', requirePermission('settings.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;

    const [allMembers, totalComputers, activeComputers] = await Promise.all([
      getOrganisationMembers(orgId!),
      Computer.countDocuments({ organisationId: orgId }),
      Computer.countDocuments({
        organisationId: orgId,
        status: 'active',
        lastHeartbeatAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) }, // heartbeats in past 5 min
      }),
    ]);
    const totalUsers = allMembers.length;
    const activeUsers = allMembers.filter((m) => m.isActive).length;

    res.json({
      success: true,
      data: {
        totalUsers,
        activeUsers,
        totalComputers,
        activeComputers,
        systemHealth: 'healthy',
      },
    });
  } catch (error) {
    logger.error(`Error fetching tenant stats: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve stats.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/organisations/current/retention/status - Admins only
organisationRouter.get(
  '/current/retention/status',
  requirePermission('settings.update'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const status = await getTenantRetentionStatus(req.organisationId!);
      res.json({
        success: true,
        data: status,
      });
    } catch (error) {
      logger.error('Error fetching retention status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve data retention diagnostics.',
        errorCode: 'RETENTION_STATUS_ERROR',
      });
    }
  }
);

// POST /api/v1/organisations/current/retention/run - Execute manual retention purge (Admin only)
organisationRouter.post(
  '/current/retention/run',
  requirePermission('settings.update'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await purgeExpiredTenantData(req.organisationId!, {
        userId: req.user?.userId,
        actorName: req.user?.email ? req.user.email.split('@')[0] : 'Administrator',
        actorEmail: req.user?.email,
      });

      res.json({
        success: true,
        message: 'Data retention lifecycle purge executed successfully.',
        data: result,
      });
    } catch (error) {
      logger.error('Error executing retention purge:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to execute data retention purge.',
        errorCode: 'RETENTION_PURGE_ERROR',
      });
    }
  }
);

