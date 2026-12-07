import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { SystemEvent, SystemEventType } from '../models/SystemEvent.js';
import { Computer } from '../models/Computer.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { logger } from '../utils/logger.js';
import { getServerNow, getIstStartOfDayUtc } from '../utils/istTime.js';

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
        orgId = payload.organisationId;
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

// GET /api/v1/system-events - Filtered event audit log
systemEventRouter.get('/', authenticateUser, tenantGuard, async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { computerId, eventType, startDate, endDate, limit = '100' } = req.query;

    const query: Record<string, unknown> = { organisationId: orgId };

    if (computerId) query.computerId = computerId;
    if (eventType) query.eventType = eventType;

    if (startDate && endDate) {
      query.eventTimestamp = { $gte: new Date(String(startDate)), $lte: new Date(String(endDate)) };
    } else if (startDate) {
      query.eventTimestamp = { $gte: new Date(String(startDate)) };
    }

    const events = await SystemEvent.find(query)
      .populate('computerId', 'computerName machineGuid osPlatform')
      .populate('userId', 'name email department')
      .sort({ eventTimestamp: -1 })
      .limit(Math.min(parseInt(String(limit), 10) || 100, 500));

    res.json({
      success: true,
      data: events,
      meta: { count: events.length },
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
systemEventRouter.get('/stats', authenticateUser, tenantGuard, async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const today = getIstStartOfDayUtc();

    const [startupsToday, locksToday, sleepsToday, totalEventsToday, computers] = await Promise.all([
      SystemEvent.countDocuments({ organisationId: orgId, eventType: 'startup', eventTimestamp: { $gte: today } }),
      SystemEvent.countDocuments({ organisationId: orgId, eventType: 'lock', eventTimestamp: { $gte: today } }),
      SystemEvent.countDocuments({ organisationId: orgId, eventType: 'sleep', eventTimestamp: { $gte: today } }),
      SystemEvent.countDocuments({ organisationId: orgId, eventTimestamp: { $gte: today } }),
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
