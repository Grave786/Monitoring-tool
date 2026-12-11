import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { SystemEvent, SystemEventType } from '../models/SystemEvent.js';
import { Computer } from '../models/Computer.js';
import { User } from '../models/User.js';
import { getOrganisationMemberMap, checkUserSessionValidity } from '../utils/orgMembers.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logger } from '../utils/logger.js';
import { getServerNow, getIstStartOfDayUtc, parseIstDateRange, escapeRegex } from '../utils/istTime.js';

export const systemEventRouter = Router();

const eventPayloadSchema = z.object({
  eventType: z.enum([
    'startup',
    'shutdown',
    'lock',
    'unlock',
    'sleep',
    'wake',
    'power_plugged',
    'power_unplugged',
    'battery_low',
  ] as [SystemEventType, ...SystemEventType[]]),
  eventTimestamp: z.string().optional(),
  details: z
    .object({
      batteryPercent: z.number().optional(),
      isPlugged: z.boolean().optional(),
      powerSource: z.enum(['AC', 'Battery']).optional(),
      bootTime: z.string().optional(),
      uptimeSeconds: z.number().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});

const ingestEventsSchema = z.union([
  eventPayloadSchema,
  z.array(eventPayloadSchema),
]);

// POST /api/v1/system-events - Ingests single or batched system & power events
systemEventRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const token = (req.headers['x-device-token'] as string) || 
      (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);

    let orgId: string | undefined = undefined;
    let computerId: mongoose.Types.ObjectId | undefined = undefined;
    let userId: mongoose.Types.ObjectId | undefined = undefined;

    if (token) {
      const computer = await Computer.findOne({ deviceToken: token, status: { $ne: 'revoked' } });
      if (!computer) {
        res.status(401).json({
          success: false,
          message: 'Unrecognized or revoked device token.',
          errorCode: 'DEVICE_UNRECOGNIZED',
        });
        return;
      }
      orgId = computer.organisationId.toString();
      computerId = computer._id as mongoose.Types.ObjectId;
      userId = computer.assignedUserId;
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      const { verifyAccessToken } = await import('../utils/auth.js');
      try {
        const payload = verifyAccessToken(req.headers.authorization.split(' ')[1]);
        orgId = payload.organisationId ?? undefined;
      } catch {
        res.status(401).json({ success: false, message: 'Invalid token.' });
        return;
      }
    }

    if (!orgId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required to ingest system events.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    if (userId) {
      const userCheck = await checkUserSessionValidity(userId.toString());
      if (!userCheck.valid && userCheck.errorCode === 'ACCOUNT_INACTIVE') {
        res.status(403).json({
          success: false,
          message: userCheck.reason || 'Account is inactive or suspended.',
          errorCode: 'ACCOUNT_INACTIVE',
        });
        return;
      }
    }

    const parsed = ingestEventsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid system event payload',
        errors: parsed.error.format(),
      });
      return;
    }

    const rawList = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
    const createdEvents = [];

    for (const item of rawList) {
      const timestamp = getServerNow();
      const bootTime = item.details?.bootTime ? new Date(item.details.bootTime) : undefined;

      const event = await SystemEvent.create({
        organisationId: orgId,
        computerId,
        userId,
        eventType: item.eventType,
        eventTimestamp: timestamp,
        details: {
          ...item.details,
          bootTime,
        },
      });
      createdEvents.push(event);

      // Reflect current state onto Computer document
      if (computerId) {
        const computer = await Computer.findById(computerId);
        if (computer) {
          if (item.eventType === 'lock') computer.sessionState = 'locked';
          else if (item.eventType === 'unlock' || item.eventType === 'wake' || item.eventType === 'startup') computer.sessionState = 'unlocked';
          else if (item.eventType === 'sleep') computer.sessionState = 'sleeping';
          else if (item.eventType === 'shutdown') computer.sessionState = 'shutdown';

          if (item.details?.batteryPercent !== undefined) {
            computer.powerStatus = {
              batteryPercent: item.details.batteryPercent,
              isPlugged: item.details.isPlugged ?? true,
              powerSource: item.details.powerSource || (item.details.isPlugged ? 'AC' : 'Battery'),
            };
          }
          await computer.save();
        }
      }
    }

    logger.info(`Ingested ${createdEvents.length} system events for organisation ${orgId}`);

    res.status(201).json({
      success: true,
      message: `Successfully recorded ${createdEvents.length} system events.`,
      data: {
        ingestedCount: createdEvents.length,
      },
    });
  } catch (error) {
    logger.error(`Error ingesting system events: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to record system events.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const systemEventsQuerySchema = z.object({
  computerId: z.string().optional(),
  userId: z.string().optional(),
  eventType: z.string().optional(),
  search: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

// GET /api/v1/system-events - Filtered event audit log
systemEventRouter.get('/', authenticateUser, tenantGuard, requirePermission('system_events.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const parsedQuery = systemEventsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid system event filter parameters.',
        errors: parsedQuery.error.format(),
      });
      return;
    }

    const { computerId, userId, eventType, search, from, to, startDate, endDate } = parsedQuery.data;
    const { page, limit: limitNum, skip } = parsePagination(req.query as Record<string, unknown>, 10, 500);

    const query: Record<string, unknown> = { organisationId: orgId };

    if (computerId && mongoose.Types.ObjectId.isValid(computerId)) query.computerId = computerId;
    if (userId && mongoose.Types.ObjectId.isValid(userId)) query.userId = userId;
    if (eventType) {
      if (eventType === 'power') {
        query.eventType = { $in: ['power_plugged', 'power_unplugged', 'battery_low'] };
      } else {
        query.eventType = eventType;
      }
    }

    if (from || to) {
      let range;
      try {
        range = parseIstDateRange(from, to, 31);
      } catch (rangeErr) {
        res.status(400).json({
          success: false,
          message: (rangeErr as Error).message,
          errorCode: 'INVALID_DATE_RANGE',
        });
        return;
      }
      query.eventTimestamp = { $gte: range.fromUtc, $lte: range.toUtc };
    } else if (startDate && endDate) {
      query.eventTimestamp = { $gte: new Date(String(startDate)), $lte: new Date(String(endDate)) };
    } else if (startDate) {
      query.eventTimestamp = { $gte: new Date(String(startDate)) };
    } else {
      const range = parseIstDateRange(undefined, undefined, 31);
      query.eventTimestamp = { $gte: range.fromUtc, $lte: range.toUtc };
    }

    if (search && search.trim()) {
      const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: search.trim() });
      const orClauses: Record<string, unknown>[] = [
        { eventType: safeRegex },
        { details: safeRegex },
      ];
      if (matchedUserIds.length > 0) {
        orClauses.push({ userId: { $in: matchedUserIds } });
      }
      query.$or = orClauses;
    }

    const [total, events] = await Promise.all([
      SystemEvent.countDocuments(query),
      SystemEvent.find(query)
        .populate('computerId', 'computerName machineGuid osPlatform')
        .populate('userId', 'name email department')
        .sort({ eventTimestamp: -1 })
        .skip(skip)
        .limit(limitNum),
    ]);

    const pagination = buildPaginationMeta(total, page, limitNum);

    res.json({
      success: true,
      data: events,
      meta: { count: events.length, ...pagination },
      pagination,
    });
  } catch (error) {
    logger.error(`Error querying system events: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve system events.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/system-events/stats - Aggregated hardware and session overview
systemEventRouter.get('/stats', authenticateUser, tenantGuard, requirePermission('system_events.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { from, to, userId, eventType, search } = req.query;
    let fromUtc = getIstStartOfDayUtc();
    let toUtc: Date | undefined;
    if (from || to) {
      try {
        const range = parseIstDateRange(from ? String(from) : undefined, to ? String(to) : undefined, 31);
        fromUtc = range.fromUtc;
        toUtc = range.toUtc;
      } catch (rangeErr) {
        res.status(400).json({
          success: false,
          message: (rangeErr as Error).message,
          errorCode: 'INVALID_DATE_RANGE',
        });
        return;
      }
    }

    const tsFilter = toUtc ? { $gte: fromUtc, $lte: toUtc } : { $gte: fromUtc };
    const baseFilter: Record<string, unknown> = { organisationId: orgId, eventTimestamp: tsFilter };
    if (userId && mongoose.Types.ObjectId.isValid(String(userId))) {
      baseFilter.userId = String(userId);
    }
    if (eventType && String(eventType).trim()) {
      const et = String(eventType).trim();
      if (et === 'power') {
        baseFilter.eventType = { $in: ['power_plugged', 'power_unplugged', 'battery_low'] };
      } else {
        baseFilter.eventType = et;
      }
    }
    if (search && String(search).trim()) {
      const safeRegex = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
      const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: String(search).trim() });
      const orClauses: Record<string, unknown>[] = [
        { eventType: safeRegex },
        { details: safeRegex },
      ];
      if (matchedUserIds.length > 0) {
        orClauses.push({ userId: { $in: matchedUserIds } });
      }
      baseFilter.$or = orClauses;
    }

    const [startupsToday, locksToday, sleepsToday, totalEventsToday, computers] = await Promise.all([
      SystemEvent.countDocuments({ ...baseFilter, eventType: 'startup' }),
      SystemEvent.countDocuments({ ...baseFilter, eventType: 'lock' }),
      SystemEvent.countDocuments({ ...baseFilter, eventType: 'sleep' }),
      SystemEvent.countDocuments(baseFilter),
      Computer.find({ organisationId: orgId }),
    ]);

    let onACCount = 0;
    let onBatteryCount = 0;
    let lockedCount = 0;
    let unlockedCount = 0;

    for (const c of computers) {
      if (c.powerStatus?.powerSource === 'Battery' || c.powerStatus?.isPlugged === false) {
        onBatteryCount++;
      } else {
        onACCount++;
      }

      if (c.sessionState === 'locked') {
        lockedCount++;
      } else {
        unlockedCount++;
      }
    }

    res.json({
      success: true,
      data: {
        summary: {
          startupsToday,
          locksToday,
          sleepsToday,
          totalEventsToday,
        },
        powerOverview: {
          onACCount,
          onBatteryCount,
          totalMonitored: computers.length,
        },
        sessionOverview: {
          lockedCount,
          unlockedCount,
        },
      },
    });
  } catch (error) {
    logger.error(`Error generating system event stats: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve stats.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
