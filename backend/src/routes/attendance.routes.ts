import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Attendance } from '../models/Attendance.js';
import { Computer } from '../models/Computer.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { logger } from '../utils/logger.js';
import { getServerNow, getIstDateString, getIstHoursAndMinutes, parseIstDateRange } from '../utils/istTime.js';

export const attendanceRouter = Router();

interface ShiftTimings {
  shiftStart: string;
  shiftEnd: string;
  lateAfter: string;
  earlyBefore: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

async function getOrgShiftTimings(orgId: string): Promise<ShiftTimings> {
  const org = await Organisation.findById(orgId).select('settings').lean();
  return {
    shiftStart: org?.settings?.shiftStart || '10:00',
    shiftEnd: org?.settings?.shiftEnd || '19:00',
    lateAfter: org?.settings?.lateAfter || '10:10',
    earlyBefore: org?.settings?.earlyBefore || '18:55',
  };
}

const syncAttendanceSchema = z.object({
  activeSeconds: z.number().min(0).max(300).default(0),
  idleSeconds: z.number().min(0).max(300).default(0),
  isIdle: z.boolean().default(false),
  userId: z.string().optional(),
  date: z.string().optional(),
});

// POST /api/v1/attendance/sync - Ingests active/idle time slices from agent or client
attendanceRouter.post('/sync', async (req: Request, res: Response): Promise<void> => {
  try {
    const token = (req.headers['x-device-token'] as string) || 
      (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);
    const orgHeader = req.headers['x-organisation-id'] as string;

    let orgId: string | undefined = undefined;
    let computerId: mongoose.Types.ObjectId | undefined = undefined;
    let targetUserId: string | undefined = undefined;

    if (token) {
      // Authenticate via Agent device token
      const computer = await Computer.findOne({ deviceToken: token, status: { $ne: 'revoked' } });
      if (!computer) {
        res.status(401).json({
          success: false,
          message: 'Invalid or revoked device token.',
          errorCode: 'UNAUTHORIZED_DEVICE',
        });
        return;
      }
      orgId = computer.organisationId.toString();
      computerId = computer._id as mongoose.Types.ObjectId;
      if (computer.assignedUserId) {
        targetUserId = computer.assignedUserId.toString();
      }
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      // Authenticate via User JWT
      const { verifyAccessToken } = await import('../utils/auth.js');
      try {
        const payload = verifyAccessToken(req.headers.authorization.split(' ')[1]);
        orgId = payload.organisationId;
        targetUserId = payload.userId;
      } catch {
        res.status(401).json({ success: false, message: 'Invalid user token.' });
        return;
      }
    }

    if (!orgId) {
      res.status(401).json({
        success: false,
        message: 'Authentication credentials (device token or user token) required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const parsed = syncAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.format(),
      });
      return;
    }

    const { activeSeconds, idleSeconds, isIdle, userId: bodyUserId } = parsed.data;

    // Resolve target employee
    const finalUserId = bodyUserId || targetUserId;
    if (!finalUserId) {
      // Auto-assign to default user in this organisation if unassigned
      const defaultUser = await User.findOne({ organisationId: orgId, status: 'active' });
      if (!defaultUser) {
        res.status(404).json({
          success: false,
          message: 'No active employee found for attendance assignment.',
          errorCode: 'USER_NOT_FOUND',
        });
        return;
      }
      targetUserId = defaultUser._id.toString();
    } else {
      targetUserId = finalUserId;
    }

    const now = getServerNow();
    const todayDate = getIstDateString(now);
    const { hours, minutes } = getIstHoursAndMinutes(now);
    const nowMinutes = hours * 60 + minutes;
    const shiftTimings = await getOrgShiftTimings(orgId);
    const isWithinShift =
      nowMinutes >= toMinutes(shiftTimings.shiftStart) &&
      nowMinutes <= toMinutes(shiftTimings.shiftEnd);
    const effectiveActiveSeconds = isWithinShift ? activeSeconds : 0;

    let record = await Attendance.findOne({
      organisationId: orgId,
      userId: targetUserId,
      date: todayDate,
    });

    if (!record) {
      record = new Attendance({
        organisationId: orgId,
        userId: targetUserId,
        computerId,
        date: todayDate,
        clockIn: now,
        clockOut: now,
        totalActiveSeconds: effectiveActiveSeconds,
        totalIdleSeconds: idleSeconds,
        totalWorkSeconds: effectiveActiveSeconds + idleSeconds,
        productivityScore: effectiveActiveSeconds + idleSeconds > 0 ? Math.round((effectiveActiveSeconds / (effectiveActiveSeconds + idleSeconds)) * 100) : 100,
        isCurrentlyActive: !isIdle,
        status: 'present',
        lastSyncAt: now,
      });
    } else {
      record.totalActiveSeconds += effectiveActiveSeconds;
      record.totalIdleSeconds += idleSeconds;
      record.totalWorkSeconds = record.totalActiveSeconds + record.totalIdleSeconds;
      record.clockOut = now;
      record.isCurrentlyActive = !isIdle;
      record.lastSyncAt = now;
      if (computerId) record.computerId = computerId;

      if (record.totalWorkSeconds > 0) {
        record.productivityScore = Math.min(
          100,
          Math.max(0, Math.round((record.totalActiveSeconds / record.totalWorkSeconds) * 100))
        );
      }
    }

    await record.save();

    res.json({
      success: true,
      message: 'Attendance slice synced successfully.',
      data: {
        id: record._id,
        date: record.date,
        clockIn: record.clockIn,
        clockOut: record.clockOut,
        totalActiveSeconds: record.totalActiveSeconds,
        totalIdleSeconds: record.totalIdleSeconds,
        totalWorkSeconds: record.totalWorkSeconds,
        productivityScore: record.productivityScore,
        isCurrentlyActive: record.isCurrentlyActive,
      },
    });
  } catch (error) {
    logger.error(`Error in /attendance/sync: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to sync attendance.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const todayAttendanceQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  userId: z.string().optional(),
  status: z.enum(['present', 'half_day', 'absent']).optional(),
  search: z.string().optional(),
});

// GET /api/v1/attendance/today - Live & filtered attendance summary for organization
attendanceRouter.get('/today', authenticateUser, tenantGuard, async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const parsedQuery = todayAttendanceQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid attendance filter parameters.',
        errors: parsedQuery.error.format(),
      });
      return;
    }

    const { from, to, userId, status, search } = parsedQuery.data;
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

    const filter: Record<string, unknown> = {
      organisationId: orgId,
      date: range.from === range.to ? range.from : { $gte: range.from, $lte: range.to },
    };

    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      filter.userId = userId;
    }
    if (status) {
      filter.status = status;
    }

    const rawRecords = await Attendance.find(filter)
      .populate('userId', 'name email role department designation')
      .populate('computerId', 'computerName osPlatform monitoringLevel')
      .sort({ date: -1, clockIn: 1 });

    const trimmedSearch = search?.trim().toLowerCase() || '';
    const records = trimmedSearch
      ? rawRecords.filter((r) => {
          const u = r.userId as unknown as { name?: string; email?: string } | null;
          const c = r.computerId as unknown as { computerName?: string } | null;
          return (
            (u?.name && u.name.toLowerCase().includes(trimmedSearch)) ||
            (u?.email && u.email.toLowerCase().includes(trimmedSearch)) ||
            (c?.computerName && c.computerName.toLowerCase().includes(trimmedSearch))
          );
        })
      : rawRecords;

    let totalActiveCount = 0;
    let totalIdleCount = 0;
    let sumProductivity = 0;

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const attendees = records.map((r) => {
      const isOnline = r.lastSyncAt > fiveMinutesAgo;
      const isActuallyActive = isOnline && r.isCurrentlyActive;

      if (isActuallyActive) {
        totalActiveCount++;
      } else if (isOnline) {
        totalIdleCount++;
      }
      sumProductivity += r.productivityScore;

      return {
        id: r._id,
        user: r.userId,
        computer: r.computerId,
        date: r.date,
        clockIn: r.clockIn,
        clockOut: r.clockOut,
        totalActiveSeconds: r.totalActiveSeconds,
        totalIdleSeconds: r.totalIdleSeconds,
        totalWorkSeconds: r.totalWorkSeconds,
        productivityScore: r.productivityScore,
        isOnline,
        isCurrentlyActive: isActuallyActive,
        status: r.status,
        lastSyncAt: r.lastSyncAt,
      };
    });

    const avgProductivity = records.length > 0 ? Math.round(sumProductivity / records.length) : 100;

    res.json({
      success: true,
      data: {
        date: range.from === range.to ? range.from : `${range.from} to ${range.to}`,
        from: range.from,
        to: range.to,
        summary: {
          totalPresent: records.length,
          currentlyActive: totalActiveCount,
          currentlyIdle: totalIdleCount,
          averageProductivity: avgProductivity,
        },
        attendees,
      },
    });
  } catch (error) {
    logger.error(`Error getting today attendance: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve attendance overview.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/attendance/timesheets - Historical timesheets query
attendanceRouter.get('/timesheets', authenticateUser, tenantGuard, async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { startDate, endDate, userId } = req.query;

    const query: Record<string, unknown> = { organisationId: orgId };

    if (userId) query.userId = userId;

    if (startDate && endDate) {
      query.date = { $gte: String(startDate), $lte: String(endDate) };
    } else if (startDate) {
      query.date = { $gte: String(startDate) };
    }

    const records = await Attendance.find(query)
      .populate('userId', 'name email role department designation')
      .sort({ date: -1, clockIn: -1 })
      .limit(200);

    res.json({
      success: true,
      data: records,
      meta: { count: records.length },
    });
  } catch (error) {
    logger.error(`Error getting timesheets: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve timesheets.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// Helper for authenticating attendance requests from either desktop agent (device token) or web client (JWT)
async function resolveAttendanceActor(req: Request) {
  const token = (req.headers['x-device-token'] as string) || 
    (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);
  let orgId: string | undefined = undefined;
  let computerId: mongoose.Types.ObjectId | undefined = undefined;
  let targetUserId: string | undefined = undefined;

  if (token) {
    const computer = await Computer.findOne({ deviceToken: token, status: { $ne: 'revoked' } });
    if (computer) {
      orgId = computer.organisationId.toString();
      computerId = computer._id as mongoose.Types.ObjectId;
      if (computer.assignedUserId) {
        targetUserId = computer.assignedUserId.toString();
      }
    }
  } else if (req.headers.authorization?.startsWith('Bearer ')) {
    const { verifyAccessToken } = await import('../utils/auth.js');
    try {
      const payload = verifyAccessToken(req.headers.authorization.split(' ')[1]);
      orgId = payload.organisationId;
      targetUserId = payload.userId;
    } catch {}
  }

  return { orgId, computerId, targetUserId };
}

// POST /api/v1/attendance/clock-in - Explicit attendance clock-in with 10:10 AM threshold
attendanceRouter.post('/clock-in', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, computerId, targetUserId: detectedUserId } = await resolveAttendanceActor(req);
    const userId = req.body.userId || detectedUserId;

    if (!orgId || !userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required. No valid employee or device identity resolved.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const now = getServerNow();
    const { hours, minutes } = getIstHoursAndMinutes(now);
    const shiftTimings = await getOrgShiftTimings(orgId);

    // Late cutoff configured per organisation (IST)
    const isLate = hours * 60 + minutes > toMinutes(shiftTimings.lateAfter);
    const todayDate = getIstDateString(now);

    let record = await Attendance.findOne({
      organisationId: orgId,
      userId,
      date: todayDate,
    });

    if (!record) {
      record = new Attendance({
        organisationId: orgId,
        userId,
        computerId,
        date: todayDate,
        clockIn: now,
        clockOut: now,
        totalActiveSeconds: 0,
        totalIdleSeconds: 0,
        totalWorkSeconds: 0,
        productivityScore: 100,
        isCurrentlyActive: true,
        status: isLate ? 'half_day' : 'present',
        lastSyncAt: now,
      });
    } else {
      // Re-activating or updating clockIn
      record.isCurrentlyActive = true;
      record.lastSyncAt = now;
      if (computerId) record.computerId = computerId;
      if (isLate && record.status !== 'half_day') {
        record.status = 'half_day';
      }
    }

    await record.save();

    res.json({
      success: true,
      serverTime: now.toISOString(),
      message: isLate
        ? `Attendance clocked in as Half Day (after ${shiftTimings.lateAfter} IST).`
        : 'Attendance clocked in successfully (Present).',
      data: {
        id: record._id,
        date: record.date,
        clockIn: record.clockIn,
        clockOut: record.clockOut,
        status: record.status,
        isLate,
        isCurrentlyActive: record.isCurrentlyActive,
        totalActiveSeconds: record.totalActiveSeconds,
        shiftTimings,
      },
    });
  } catch (error) {
    logger.error(`Error in /attendance/clock-in: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to clock in.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/attendance/clock-out - Explicit attendance clock-out with 6:55 PM (18:55) threshold
attendanceRouter.post('/clock-out', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, targetUserId: detectedUserId } = await resolveAttendanceActor(req);
    const userId = req.body.userId || detectedUserId;

    if (!orgId || !userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required. No valid employee or device identity resolved.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const now = getServerNow();
    const { hours, minutes } = getIstHoursAndMinutes(now);
    const shiftTimings = await getOrgShiftTimings(orgId);

    // Early checkout cutoff configured per organisation (IST)
    const isEarly = hours * 60 + minutes < toMinutes(shiftTimings.earlyBefore);
    const todayDate = getIstDateString(now);

    let record = await Attendance.findOne({
      organisationId: orgId,
      userId,
      date: todayDate,
    });

    if (!record) {
      record = new Attendance({
        organisationId: orgId,
        userId,
        date: todayDate,
        clockIn: now,
        clockOut: now,
        totalActiveSeconds: 0,
        totalIdleSeconds: 0,
        totalWorkSeconds: 0,
        productivityScore: 100,
        isCurrentlyActive: false,
        status: 'half_day',
        lastSyncAt: now,
      });
    } else {
      record.clockOut = now;
      record.isCurrentlyActive = false;
      record.lastSyncAt = now;
      if (isEarly) {
        record.status = 'half_day';
      }
    }

    await record.save();

    res.json({
      success: true,
      serverTime: now.toISOString(),
      message: isEarly
        ? `Attendance stopped. Marked as Half Day due to early logout before ${shiftTimings.earlyBefore} IST.`
        : 'Attendance stopped successfully.',
      data: {
        id: record._id,
        date: record.date,
        clockIn: record.clockIn,
        clockOut: record.clockOut,
        status: record.status,
        isEarly,
        isCurrentlyActive: record.isCurrentlyActive,
        totalActiveSeconds: record.totalActiveSeconds,
        shiftTimings,
      },
    });
  } catch (error) {
    logger.error(`Error in /attendance/clock-out: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to clock out.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/attendance/my-today - Get today's attendance status for current employee/agent
attendanceRouter.get('/my-today', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, targetUserId: detectedUserId } = await resolveAttendanceActor(req);
    const userId = (req.query.userId as string) || detectedUserId;

    if (!orgId || !userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required to retrieve attendance status.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const now = getServerNow();
    const todayDate = getIstDateString(now);
    const [record, shiftTimings] = await Promise.all([
      Attendance.findOne({
        organisationId: orgId,
        userId,
        date: todayDate,
      }),
      getOrgShiftTimings(orgId),
    ]);

    res.json({
      success: true,
      serverTime: now.toISOString(),
      shiftTimings,
      data: record
        ? {
            id: record._id,
            date: record.date,
            clockIn: record.clockIn,
            clockOut: record.clockOut,
            totalActiveSeconds: record.totalActiveSeconds,
            totalIdleSeconds: record.totalIdleSeconds,
            totalWorkSeconds: record.totalWorkSeconds,
            productivityScore: record.productivityScore,
            status: record.status,
            isCurrentlyActive: record.isCurrentlyActive,
          }
        : null,
    });
  } catch (error) {
    logger.error(`Error in /attendance/my-today: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch personal attendance.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
