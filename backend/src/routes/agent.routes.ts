import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Computer } from '../models/Computer.js';
import { Organisation, normalizeOrganisationDoc } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { Role, BUILT_IN_ROLES } from '../models/Role.js';
import { generateSecureDeviceToken } from '../utils/auth.js';
import { authenticateDevice } from '../middlewares/deviceAuth.middleware.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { isPlatformRole } from '../config/roles.js';
import { normalizeMemberStatus } from '../utils/orgMembers.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { AuditLog } from '../models/AuditLog.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const agentRouter = Router();

const pairAgentSchema = z.object({
  organisationSlug: z.string().optional(),
  organisationId: z.string().optional(),
  machineGuid: z.string().min(1),
  computerName: z.string().min(1),
  osPlatform: z.string().default('Windows'),
  osVersion: z.string().default('Unknown'),
  agentVersion: z.string().default('1.0.0'),
  assignedUserEmail: z.string().email().optional(),
});

// POST /api/v1/agents/pair - Device provisioning & pairing token exchange
agentRouter.post('/pair', async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = pairAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid agent registration payload.',
        errors: parsed.error.format(),
      });
      return;
    }

    const { organisationSlug, organisationId, machineGuid, computerName, osPlatform, osVersion, agentVersion, assignedUserEmail } = parsed.data;

    let targetOrg = null;
    if (organisationId) {
      targetOrg = await Organisation.findById(organisationId);
    } else if (organisationSlug) {
      targetOrg = await Organisation.findOne({
        $or: [{ slug: organisationSlug.toLowerCase() }, { org_id: organisationSlug.trim() }],
      });
    } else {
      // Fallback: Default to first non-suspended organisation if none specified in single-org dev environments
      targetOrg = await Organisation.findOne({ status: { $ne: 'suspended' } });
    }

    if (!targetOrg) {
      res.status(404).json({
        success: false,
        message: 'Specified organisation could not be resolved. Please verify organization credentials.',
        errorCode: 'ORGANISATION_NOT_FOUND',
      });
      return;
    }

    if (targetOrg.status === 'suspended') {
      res.status(403).json({
        success: false,
        message: 'Organisation is suspended. Agent pairing is disabled.',
        errorCode: 'ORGANISATION_SUSPENDED',
      });
      return;
    }

    // Check if machine is already registered in this organization
    let computer = await Computer.findOne({
      organisationId: targetOrg._id,
      machineGuid,
    });

    // Check assigned user if email provided
    let assignedUserId = undefined;
    let assignedUserName: string | undefined;
    let assignedUserEmailResolved: string | undefined;
    let monitoringLevel = targetOrg.settings?.defaultMonitoringLevel || 'level_1';

    if (assignedUserEmail) {
      const normalizedEmail = assignedUserEmail.toLowerCase();
      const platformUser = await User.findOne({ email: normalizedEmail, role: 'super_admin' }).select('_id role').lean();
      if (platformUser) {
        res.status(403).json({
          success: false,
          message: 'Platform super_admin accounts cannot be paired with desktop agents.',
          errorCode: 'SUPER_ADMIN_PAIRING_FORBIDDEN',
        });
        return;
      }

      const user = await User.findOne({
        organisationId: targetOrg._id,
        email: normalizedEmail,
      });
      if (user) {
        if (isPlatformRole(user.role)) {
          res.status(403).json({
            success: false,
            message: 'Platform super_admin accounts cannot be paired with desktop agents.',
            errorCode: 'SUPER_ADMIN_PAIRING_FORBIDDEN',
          });
          return;
        }
        const userNorm = normalizeMemberStatus(user.status, user.isActive);
        if (!userNorm.isActive && user.organisationId) {
          res.status(403).json({
            success: false,
            message: 'Your account is suspended or inactive. Please contact your administrator.',
            errorCode: 'ACCOUNT_INACTIVE',
          });
          return;
        }
        assignedUserId = user._id;
        assignedUserName = user.name;
        assignedUserEmailResolved = user.email;
        // Built-in role policy mapping: HR, Manager, BDA -> Level 1; Employee, Admin -> Level 2
        if (['hr', 'manager', 'bda'].includes(user.role)) {
          monitoringLevel = 'level_1';
        } else if (user.role === 'employee' || user.role === 'admin') {
          monitoringLevel = 'level_2';
        } else if (!(BUILT_IN_ROLES as readonly string[]).includes(user.role.toLowerCase())) {
          const customRole = await Role.findOne({
            organisationId: targetOrg._id,
            normalizedName: user.role.trim().toLowerCase(),
          }).lean();
          if (customRole) {
            monitoringLevel = customRole.monitoringLevel;
          }
        }
      } else {
        const escapedEmail = normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const orgKeys = [targetOrg.org_id, targetOrg.slug].filter(Boolean);
        const employee = orgKeys.length
          ? await Employee.findOne({
              email: { $regex: `^${escapedEmail}$`, $options: 'i' },
              org_id: { $in: orgKeys },
            }).lean()
          : null;
        if (employee) {
          const empNorm = normalizeMemberStatus(employee.status);
          if (!empNorm.isActive) {
            res.status(403).json({
              success: false,
              message: 'Your account is suspended or inactive. Please contact your administrator.',
              errorCode: 'ACCOUNT_INACTIVE',
            });
            return;
          }
          {
            assignedUserId = employee._id;
            assignedUserName =
              employee.name ||
              [employee.first_name, employee.last_name].filter(Boolean).join(' ').trim() ||
              employee.email;
            assignedUserEmailResolved = employee.email;

            const roleDoc = employee.role_id ? await Role.findById(employee.role_id).lean() : null;
            const rawRoleName = String(roleDoc?.name || (roleDoc as any)?.role_name || 'employee').trim();
            const safeRoleLower = isPlatformRole(rawRoleName) ? 'employee' : rawRoleName.toLowerCase();
            if (['hr', 'manager', 'bda'].includes(safeRoleLower)) {
              monitoringLevel = 'level_1';
            } else if (safeRoleLower === 'employee' || safeRoleLower === 'admin') {
              monitoringLevel = 'level_2';
            } else if (roleDoc?.monitoringLevel) {
              monitoringLevel = roleDoc.monitoringLevel;
            }
          }
        }
      }
    }

    if (!computer) {
      const maxDevices = targetOrg.limits?.maxDevices ?? 50;
      const currentDeviceCount = await Computer.countDocuments({ organisationId: targetOrg._id });
      if (currentDeviceCount >= maxDevices) {
        res.status(403).json({
          success: false,
          message: `Device limit reached (${maxDevices}). Upgrade your plan or contact your platform administrator.`,
          errorCode: 'PLAN_LIMIT_REACHED',
        });
        return;
      }

      const deviceToken = generateSecureDeviceToken();
      computer = await Computer.create({
        organisationId: targetOrg._id,
        assignedUserId,
        computerName,
        machineGuid,
        osPlatform,
        osVersion,
        agentVersion,
        deviceToken,
        monitoringLevel,
        status: 'active',
        lastHeartbeatAt: new Date(),
      });
      logger.info(`New agent device registered: '${computerName}' (${machineGuid}) for organisation '${targetOrg.name}'`);
    } else {
      // Update metadata on re-pair
      computer.computerName = computerName;
      computer.osVersion = osVersion;
      computer.agentVersion = agentVersion;
      computer.status = 'active';
      if (assignedUserId) computer.assignedUserId = assignedUserId;
      if (monitoringLevel) computer.monitoringLevel = monitoringLevel;
      await computer.save();
    }

    // Record AGENT_APP_STARTED at most once per 10 minutes per user and computer
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const throttleQuery: Record<string, unknown> = {
      organisationId: targetOrg._id,
      action: 'AGENT_APP_STARTED',
      resourceId: computer._id.toString(),
      createdAt: { $gte: tenMinutesAgo },
    };
    if (assignedUserId) {
      throttleQuery.userId = assignedUserId;
    }
    const recentlyLogged = await AuditLog.exists(throttleQuery);
    if (!recentlyLogged) {
      void logAuditEvent({
        organisationId: targetOrg._id,
        userId: assignedUserId,
        actorName: assignedUserName || computerName,
        actorEmail: assignedUserEmailResolved || assignedUserEmail?.toLowerCase(),
        action: 'AGENT_APP_STARTED',
        category: 'authentication',
        severity: 'info',
        resourceType: 'Computer',
        resourceId: computer._id.toString(),
        description: `Desktop agent started on '${computerName}'`,
        details: {
          source: 'agent',
          computerId: computer._id.toString(),
          computerName,
          agentVersion,
        },
        req,
      });
    }

    const normOrg = normalizeOrganisationDoc(targetOrg);
    res.status(200).json({
      success: true,
      message: 'Agent device paired and verified successfully.',
      data: {
        deviceToken: computer.deviceToken,
        organisationId: targetOrg._id,
        organisationName: normOrg.org_name,
        computerId: computer._id,
        monitoringLevel: computer.monitoringLevel,
        settings: {
          screenshotIntervalSeconds: targetOrg.settings?.screenshotIntervalSeconds || 60,
          idleThresholdSeconds: targetOrg.settings?.idleThresholdSeconds || 180,
          captureScreenshots: computer.monitoringLevel === 'level_2',
          shiftTimings: {
            shiftStart: targetOrg.settings?.shiftStart || '10:00',
            shiftEnd: targetOrg.settings?.shiftEnd || '19:00',
            lateAfter: targetOrg.settings?.lateAfter || '10:10',
            earlyBefore: targetOrg.settings?.earlyBefore || '18:55',
          },
          lunchBreak: {
            enabled: Boolean(targetOrg.settings?.lunchEnabled),
            start: targetOrg.settings?.lunchStart || '13:00',
            end: targetOrg.settings?.lunchEnd || '14:00',
          },
        },
      },
    });
  } catch (error) {
    logger.error(`Error pairing agent: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to pair device.',
      errorCode: 'PAIRING_FAILED',
    });
  }
});

const heartbeatSchema = z.object({
  cpuPercent: z.number().optional(),
  memoryPercent: z.number().optional(),
  diskPercent: z.number().optional(),
  activeWindow: z.string().optional(),
  activeProcess: z.string().optional(),
  uptimeSeconds: z.number().optional(),
  ipAddress: z.string().optional(),
  sessionState: z.enum(['unlocked', 'locked', 'sleeping', 'shutdown']).optional(),
  powerStatus: z
    .object({
      batteryPercent: z.number().optional(),
      isPlugged: z.boolean().optional(),
      powerSource: z.enum(['AC', 'Battery']).optional(),
    })
    .optional(),
});

// POST /api/v1/agents/heartbeat - Periodic device heartbeat ingestion
agentRouter.post('/heartbeat', authenticateDevice, async (req: Request, res: Response): Promise<void> => {
  try {
    const computer = req.device!;
    const parsed = heartbeatSchema.safeParse(req.body);

    const telemetry = parsed.success ? parsed.data : {};

    computer.lastHeartbeatAt = new Date();
    computer.lastHeartbeatData = telemetry;
    computer.status = 'active';
    if (parsed.success) {
      if (parsed.data.sessionState) computer.sessionState = parsed.data.sessionState;
      if (parsed.data.powerStatus) computer.powerStatus = parsed.data.powerStatus;
    }
    await computer.save();

    // Fetch org settings to send back updated policy if needed
    const org = await Organisation.findById(computer.organisationId);

    res.json({
      success: true,
      data: {
        serverTime: Date.now(),
        serverTimeIso: new Date().toISOString(),
        monitoringLevel: computer.monitoringLevel,
        settings: {
          screenshotIntervalSeconds: org?.settings?.screenshotIntervalSeconds || 60,
          idleThresholdSeconds: org?.settings?.idleThresholdSeconds || 180,
          captureScreenshots: computer.monitoringLevel === 'level_2',
          shiftTimings: {
            shiftStart: org?.settings?.shiftStart || '10:00',
            shiftEnd: org?.settings?.shiftEnd || '19:00',
            lateAfter: org?.settings?.lateAfter || '10:10',
            earlyBefore: org?.settings?.earlyBefore || '18:55',
          },
          lunchBreak: {
            enabled: Boolean(org?.settings?.lunchEnabled),
            start: org?.settings?.lunchStart || '13:00',
            end: org?.settings?.lunchEnd || '14:00',
          },
        },
      },
    });
  } catch (error) {
    logger.error(`Agent heartbeat error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to process heartbeat.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/agents/devices - List all registered devices
agentRouter.get('/devices', authenticateUser, tenantGuard, requirePermission('devices.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { page, limit, skip, hasPagination } = parsePagination(
      req.query as Record<string, unknown>,
      10,
      200
    );

    const total = await Computer.countDocuments({ organisationId: orgId });
    const query = Computer.find({ organisationId: orgId })
      .populate('assignedUserId', 'name email role department')
      .sort({ lastHeartbeatAt: -1 });
    if (hasPagination) {
      query.skip(skip).limit(limit);
    }
    const computers = await query;

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const formatted = computers.map((c) => {
      const isOnline = c.lastHeartbeatAt ? new Date(c.lastHeartbeatAt) > fiveMinutesAgo : false;
      return {
        id: c._id,
        computerName: c.computerName,
        machineGuid: c.machineGuid,
        osPlatform: c.osPlatform,
        osVersion: c.osVersion,
        agentVersion: c.agentVersion,
        status: isOnline ? 'online' : 'offline',
        sessionState: c.sessionState || 'unlocked',
        powerStatus: c.powerStatus || { batteryPercent: 100, isPlugged: true, powerSource: 'AC' },
        monitoringLevel: c.monitoringLevel,
        assignedUser: c.assignedUserId,
        lastHeartbeatAt: c.lastHeartbeatAt,
        telemetry: c.lastHeartbeatData,
        createdAt: c.createdAt,
      };
    });

    const effectiveLimit = hasPagination ? limit : Math.max(1, total);
    const pagination = buildPaginationMeta(total, hasPagination ? page : 1, effectiveLimit);

    res.json({
      success: true,
      data: formatted,
      meta: { count: formatted.length, ...pagination },
      pagination,
    });
  } catch (error) {
    logger.error(`Error listing devices: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve devices.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// PATCH /api/v1/agents/devices/:id/policy - Update device monitoring level or assignment
agentRouter.patch(
  '/devices/:id/policy',
  authenticateUser,
  tenantGuard,
  requirePermission('devices.update'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { monitoringLevel, assignedUserId } = req.body;
      const computer = await Computer.findOne({
        _id: req.params.id,
        organisationId: req.organisationId,
      });

      if (!computer) {
        res.status(404).json({
          success: false,
          message: 'Device not found.',
          errorCode: 'DEVICE_NOT_FOUND',
        });
        return;
      }

      if (monitoringLevel) computer.monitoringLevel = monitoringLevel;
      if (assignedUserId !== undefined) computer.assignedUserId = assignedUserId;

      await computer.save();

      res.json({
        success: true,
        message: 'Device policy updated.',
        data: computer,
      });
    } catch (error) {
      logger.error(`Error updating device policy: ${(error as Error).message}`);
      res.status(500).json({
        success: false,
        message: 'Failed to update device policy.',
        errorCode: 'INTERNAL_ERROR',
      });
    }
  }
);
