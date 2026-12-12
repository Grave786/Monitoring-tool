import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Attendance } from '../models/Attendance.js';
import { Computer } from '../models/Computer.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { getOrganisationMembers, checkUserSessionValidity } from '../utils/orgMembers.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission, resolveRequestPermissions } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';
import {
  getServerNow,
  getIstDateString,
  getIstHoursAndMinutes,
  parseIstDateRange,
  isInLunchWindow,
  computeLunchOverlapSeconds,
} from '../utils/istTime.js';
import { evaluateExtendedIdleForRecord } from '../services/idleAlert.service.js';

export const attendanceRouter = Router();

// 0 = Sunday, 6 = Saturday. Edit this array to customize weekly off days.
export const WEEK_OFF_DAYS: number[] = [0];

interface ShiftTimings {
  shiftStart: string;
  shiftEnd: string;
  lateAfter: string;
  earlyBefore: string;
}

interface OrgAttendanceConfig {
  shiftTimings: ShiftTimings;
  lunchEnabled: boolean;
  lunchStart: string;
  lunchEnd: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

async function getOrgAttendanceConfig(orgId: string): Promise<OrgAttendanceConfig> {
  const org = await Organisation.findById(orgId).select('settings').lean();
  return {
    shiftTimings: {
      shiftStart: org?.settings?.shiftStart || '10:00',
      shiftEnd: org?.settings?.shiftEnd || '19:00',
      lateAfter: org?.settings?.lateAfter || '10:10',
      earlyBefore: org?.settings?.earlyBefore || '18:55',
    },
    lunchEnabled: Boolean(org?.settings?.lunchEnabled),
    lunchStart: org?.settings?.lunchStart || '13:00',
    lunchEnd: org?.settings?.lunchEnd || '14:00',
  };
}

async function getOrgShiftTimings(orgId: string): Promise<ShiftTimings> {
  const cfg = await getOrgAttendanceConfig(orgId);
  return cfg.shiftTimings;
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
        orgId = payload.organisationId ?? undefined;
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

    if (targetUserId) {
      const userCheck = await checkUserSessionValidity(targetUserId);
      if (!userCheck.valid && userCheck.errorCode === 'ACCOUNT_INACTIVE') {
        res.status(403).json({
          success: false,
          message: userCheck.reason || 'Account is inactive or suspended.',
          errorCode: 'ACCOUNT_INACTIVE',
        });
        return;
      }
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
    const orgCfg = await getOrgAttendanceConfig(orgId);
    const shiftTimings = orgCfg.shiftTimings;
    const isWithinShift =
      nowMinutes >= toMinutes(shiftTimings.shiftStart) &&
      nowMinutes <= toMinutes(shiftTimings.shiftEnd);
    const effectiveActiveSeconds = isWithinShift ? activeSeconds : 0;

    const inLunch = isInLunchWindow(orgCfg, now);
    const sliceStart = new Date(now.getTime() - idleSeconds * 1000);
    const lunchOverlapSeconds = computeLunchOverlapSeconds(orgCfg, sliceStart, now);
    const effectiveIdleSeconds = Math.max(0, idleSeconds - lunchOverlapSeconds);

    const lunchEndUtc = orgCfg.lunchEnabled
      ? new Date(`${todayDate}T${orgCfg.lunchEnd}:00.000+05:30`)
      : null;
    const isAfterLunchEnd = Boolean(lunchEndUtc && now.getTime() >= lunchEndUtc.getTime());

    let record = await Attendance.findOne({
      organisationId: orgId,
      userId: targetUserId,
      date: todayDate,
    });

    if (!record) {
      const initialEpisodeStart =
        inLunch || !isIdle
          ? null
          : isAfterLunchEnd && lunchOverlapSeconds > 0 && lunchEndUtc
          ? lunchEndUtc
          : now;
      record = new Attendance({
        organisationId: orgId,
        userId: targetUserId,
        computerId,
        date: todayDate,
        clockIn: now,
        clockOut: now,
        totalActiveSeconds: effectiveActiveSeconds,
        totalIdleSeconds: effectiveIdleSeconds,
        totalWorkSeconds: effectiveActiveSeconds + effectiveIdleSeconds,
        productivityScore:
          effectiveActiveSeconds + effectiveIdleSeconds > 0
            ? Math.round((effectiveActiveSeconds / (effectiveActiveSeconds + effectiveIdleSeconds)) * 100)
            : 100,
        isCurrentlyActive: inLunch ? true : !isIdle,
        idleEpisodeStartedAt: initialEpisodeStart,
        idleEpisodeAlertSent: false,
        status: 'present',
        lastSyncAt: now,
      });
    } else {
      record.totalActiveSeconds += effectiveActiveSeconds;
      record.totalIdleSeconds += effectiveIdleSeconds;
      record.totalWorkSeconds = record.totalActiveSeconds + record.totalIdleSeconds;
      record.clockOut = now;
      record.isCurrentlyActive = inLunch ? true : !isIdle;
      if (inLunch) {
        record.idleEpisodeStartedAt = null;
        record.idleEpisodeAlertSent = false;
      } else if (isIdle) {
        if (!record.idleEpisodeStartedAt) {
          record.idleEpisodeStartedAt =
            isAfterLunchEnd && lunchOverlapSeconds > 0 && lunchEndUtc ? lunchEndUtc : now;
          record.idleEpisodeAlertSent = false;
        } else if (
          isAfterLunchEnd &&
          lunchEndUtc &&
          new Date(record.idleEpisodeStartedAt).getTime() < lunchEndUtc.getTime()
        ) {
          record.idleEpisodeStartedAt = lunchEndUtc;
          record.idleEpisodeAlertSent = false;
        }
      } else {
        record.idleEpisodeStartedAt = null;
        record.idleEpisodeAlertSent = false;
      }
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

    if (isIdle && !inLunch) {
      void evaluateExtendedIdleForRecord(record);
    }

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
attendanceRouter.get('/today', authenticateUser, tenantGuard, requirePermission('attendance.view'), async (req: Request, res: Response): Promise<void> => {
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
    const { page, limit, skip, hasPagination } = parsePagination(req.query as Record<string, unknown>, 10, 200);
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

    const effectivePerms = await resolveRequestPermissions(req);
    const canViewAllAttendance = effectivePerms.includes('attendance.view_all');

    if (!canViewAllAttendance) {
      filter.userId = req.user?.userId;
    } else if (userId && mongoose.Types.ObjectId.isValid(userId)) {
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

    const totalAttendees = attendees.length;
    const pagedAttendees = hasPagination
      ? attendees.slice(skip, skip + limit)
      : attendees.slice(0, 10);
    const effectiveLimit = hasPagination ? limit : 10;
    const pagination = buildPaginationMeta(totalAttendees, hasPagination ? page : 1, effectiveLimit);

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
        attendees: pagedAttendees,
        pagination,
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

const monthlyReportQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'month must be in YYYY-MM format').optional(),
  userId: z.string().optional(),
});

function formatIstTime12h(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function formatIstDateTime12h(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function formatIstDateDdMmmYyyy(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt).replace(/ /g, '-');
}

function formatDurationHm(seconds: number): string {
  const totalMins = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatDurationHHMM(seconds: number): string {
  const totalMins = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function minutesToTime12h(totalMins: number): string {
  const mins = Math.round(totalMins);
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

// GET /api/v1/attendance/monthly-report - Comprehensive monthly IST attendance & login history report
attendanceRouter.get(
  '/monthly-report',
  authenticateUser,
  tenantGuard,
  requirePermission('attendance.export'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const orgId = new mongoose.Types.ObjectId(req.organisationId!);
      const parsed = monthlyReportQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid monthly report parameters.',
          errors: parsed.error.format(),
          errorCode: 'VALIDATION_ERROR',
        });
        return;
      }

      const todayIst = getIstDateString();
      const currentMonthIst = todayIst.slice(0, 7);
      const month = parsed.data.month || currentMonthIst;

      if (month > currentMonthIst) {
        res.status(400).json({
          success: false,
          message: 'Future months are not allowed.',
          errorCode: 'INVALID_MONTH',
        });
        return;
      }

      const [yearNum, monthNum] = month.split('-').map(Number);
      if (monthNum < 1 || monthNum > 12) {
        res.status(400).json({
          success: false,
          message: 'Invalid month value.',
          errorCode: 'INVALID_MONTH',
        });
        return;
      }

      const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
      const monthStart = `${month}-01`;
      const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`;
      const fromUtc = new Date(`${monthStart}T00:00:00.000+05:30`);
      const toUtc = new Date(`${monthEnd}T23:59:59.999+05:30`);

      const userIdParam = parsed.data.userId?.trim();
      if (userIdParam && !mongoose.Types.ObjectId.isValid(userIdParam)) {
        res.status(400).json({
          success: false,
          message: 'Invalid userId parameter.',
          errorCode: 'INVALID_USER_ID',
        });
        return;
      }

      const [org, allMembers] = await Promise.all([
        Organisation.findById(orgId).select('name settings').lean(),
        getOrganisationMembers(orgId!),
      ]);

      const rawUsers = userIdParam
        ? allMembers.filter((m) => m.id === userIdParam)
        : allMembers;

      if (userIdParam && rawUsers.length === 0) {
        res.status(404).json({
          success: false,
          message: 'Employee not found in your organisation.',
          errorCode: 'USER_NOT_FOUND',
        });
        return;
      }

      const truncated = rawUsers.length > 500;
      const users = truncated ? rawUsers.slice(0, 500) : rawUsers;
      const userIds = users.map((u) => u._id);

      const shiftSettings = {
        shiftStart: org?.settings?.shiftStart || '10:00',
        lateAfter: org?.settings?.lateAfter || '10:10',
        earlyBefore: org?.settings?.earlyBefore || '18:55',
        shiftEnd: org?.settings?.shiftEnd || '19:00',
      };
      const lateCutoffMins = toMinutes(shiftSettings.lateAfter);
      const earlyCutoffMins = toMinutes(shiftSettings.earlyBefore);

      const [attendanceRecords, auditEvents, computers] = await Promise.all([
        userIds.length > 0
          ? Attendance.find({
              organisationId: orgId,
              userId: { $in: userIds },
              date: { $gte: monthStart, $lte: monthEnd },
            }).lean()
          : Promise.resolve([]),
        userIds.length > 0
          ? AuditLog.find({
              organisationId: orgId,
              action: { $in: ['AUTH_LOGIN_SUCCESS', 'AUTH_LOGOUT', 'AGENT_APP_STARTED'] },
              userId: { $in: userIds },
              createdAt: { $gte: fromUtc, $lte: toUtc },
            })
              .select('userId actorName actorEmail action details resourceType resourceId ipAddress userAgent createdAt')
              .sort({ createdAt: -1 })
              .limit(2000)
              .lean()
          : Promise.resolve([]),
        userIds.length > 0
          ? Computer.find({
              organisationId: orgId,
              assignedUserId: { $in: userIds },
            })
              .select('_id assignedUserId computerName lastHeartbeatAt')
              .lean()
          : Promise.resolve([]),
      ]);

      const attMap = new Map<string, typeof attendanceRecords[number]>();
      const attByUser = new Map<string, typeof attendanceRecords>();
      for (const rec of attendanceRecords) {
        const uid = String(rec.userId);
        attMap.set(`${uid}:${rec.date}`, rec);
        const arr = attByUser.get(uid) || [];
        arr.push(rec);
        attByUser.set(uid, arr);
      }

      const computersByUser = new Map<string, typeof computers>();
      for (const comp of computers) {
        if (!comp.assignedUserId) continue;
        const uid = String(comp.assignedUserId);
        const arr = computersByUser.get(uid) || [];
        arr.push(comp);
        computersByUser.set(uid, arr);
      }

      const getEventSource = (evt: typeof auditEvents[number]): 'agent' | 'web' => {
        const detailSource = (evt.details as Record<string, unknown> | undefined)?.source;
        if (detailSource === 'agent' || detailSource === 'web') return detailSource;
        const ua = (evt.userAgent || '').toLowerCase();
        return ua.includes('python') || ua.includes('httpx') || ua.includes('agent') ? 'agent' : 'web';
      };

      const getEventComputerId = (evt: typeof auditEvents[number]): string => {
        const detailComp = (evt.details as Record<string, unknown> | undefined)?.computerId;
        if (detailComp) return String(detailComp);
        if (evt.resourceType === 'Computer' && evt.resourceId) return String(evt.resourceId);
        return '';
      };

      const eventsByUserAsc = new Map<string, typeof auditEvents>();
      for (let i = auditEvents.length - 1; i >= 0; i--) {
        const evt = auditEvents[i];
        if (!evt.userId) continue;
        const uid = String(evt.userId);
        const arr = eventsByUserAsc.get(uid) || [];
        arr.push(evt);
        eventsByUserAsc.set(uid, arr);
      }

      interface SessionRow {
        userId: string;
        employee: string;
        email: string;
        source: 'agent' | 'web';
        startDate: string;
        startTime: string;
        startType: 'Login' | 'App started';
        endDate: string;
        endTime: string;
        endType: 'Signed out' | 'Auto sign-out' | 'Session expired' | 'Not closed';
        duration: string;
        lastActivityTime: string;
      }

      interface SessionRowInternal extends SessionRow {
        _startMs: number;
      }

      const sessions: SessionRow[] = [];
      const sessionsByUser = new Map<string, SessionRow[]>();

      for (const u of users) {
        const uid = String(u._id);
        const userEvents = eventsByUserAsc.get(uid) || [];
        const userAtts = attByUser.get(uid) || [];
        const userComps = computersByUser.get(uid) || [];

        interface OpenSession {
          source: 'agent' | 'web';
          computerId: string;
          startDt: Date;
          startDate: string;
          startTime: string;
          startType: 'Login' | 'App started';
        }

        const openSessions: OpenSession[] = [];
        const userSessionsInternal: SessionRowInternal[] = [];

        const computeLastActivity = (startMs: number, upperBoundMs: number, computerId: string): string => {
          let latestMs = 0;
          for (const rec of userAtts) {
            if (rec.lastSyncAt) {
              const ts = new Date(rec.lastSyncAt).getTime();
              if (ts >= startMs && ts <= upperBoundMs && ts > latestMs) {
                latestMs = ts;
              }
            }
          }
          for (const comp of userComps) {
            if (computerId && String(comp._id) !== computerId) continue;
            if (comp.lastHeartbeatAt) {
              const ts = new Date(comp.lastHeartbeatAt).getTime();
              if (ts >= startMs && ts <= upperBoundMs && ts > latestMs) {
                latestMs = ts;
              }
            }
          }
          return latestMs > 0 ? formatIstDateTime12h(new Date(latestMs)) : '';
        };

        const findOpenIndex = (source: 'agent' | 'web', computerId: string): number => {
          for (let idx = openSessions.length - 1; idx >= 0; idx--) {
            const candidate = openSessions[idx];
            if (candidate.source !== source) continue;
            if (computerId && candidate.computerId && candidate.computerId !== computerId) continue;
            return idx;
          }
          return -1;
        };

        for (const evt of userEvents) {
          const source = getEventSource(evt);
          const computerId = getEventComputerId(evt);
          const evtDt = new Date(evt.createdAt);

          if (evt.action === 'AUTH_LOGIN_SUCCESS' || evt.action === 'AGENT_APP_STARTED') {
            const existingIdx = findOpenIndex(source, computerId);
            if (existingIdx !== -1) {
              const prev = openSessions.splice(existingIdx, 1)[0];
              userSessionsInternal.push({
                userId: uid,
                employee: u.name,
                email: u.email,
                source: prev.source,
                startDate: prev.startDate,
                startTime: prev.startTime,
                startType: prev.startType,
                endDate: '',
                endTime: '',
                endType: 'Not closed',
                duration: '',
                lastActivityTime: computeLastActivity(prev.startDt.getTime(), evtDt.getTime(), prev.computerId),
                _startMs: prev.startDt.getTime(),
              });
            }
            openSessions.push({
              source,
              computerId,
              startDt: evtDt,
              startDate: getIstDateString(evtDt),
              startTime: formatIstTime12h(evtDt),
              startType: evt.action === 'AGENT_APP_STARTED' ? 'App started' : 'Login',
            });
          } else if (evt.action === 'AUTH_LOGOUT') {
            const existingIdx = findOpenIndex(source, computerId);
            if (existingIdx !== -1) {
              const open = openSessions.splice(existingIdx, 1)[0];
              const reason = String((evt.details as Record<string, unknown> | undefined)?.reason || 'sign_out');
              const endType: SessionRow['endType'] =
                reason === 'auto_inactivity'
                  ? 'Auto sign-out'
                  : reason === 'session_expired'
                  ? 'Session expired'
                  : 'Signed out';
              const durSec = Math.max(0, Math.round((evtDt.getTime() - open.startDt.getTime()) / 1000));
              userSessionsInternal.push({
                userId: uid,
                employee: u.name,
                email: u.email,
                source: open.source,
                startDate: open.startDate,
                startTime: open.startTime,
                startType: open.startType,
                endDate: getIstDateString(evtDt),
                endTime: formatIstTime12h(evtDt),
                endType,
                duration: formatDurationHm(durSec),
                lastActivityTime: computeLastActivity(open.startDt.getTime(), evtDt.getTime(), open.computerId),
                _startMs: open.startDt.getTime(),
              });
            }
          }
        }

        const upperBoundEnd = toUtc.getTime();
        for (const open of openSessions) {
          userSessionsInternal.push({
            userId: uid,
            employee: u.name,
            email: u.email,
            source: open.source,
            startDate: open.startDate,
            startTime: open.startTime,
            startType: open.startType,
            endDate: '',
            endTime: '',
            endType: 'Not closed',
            duration: '',
            lastActivityTime: computeLastActivity(open.startDt.getTime(), upperBoundEnd, open.computerId),
            _startMs: open.startDt.getTime(),
          });
        }

        userSessionsInternal.sort((a, b) => a._startMs - b._startMs);
        const userSessions: SessionRow[] = userSessionsInternal.map(({ _startMs: _, ...rest }) => rest);
        sessionsByUser.set(uid, userSessions);
        sessions.push(...userSessions);
      }

      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const monthDates: { dateStr: string; dayName: string; isWeekOff: boolean; isFuture: boolean }[] = [];
      let workingDaysInMonth = 0;

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${month}-${String(day).padStart(2, '0')}`;
        const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
        // +05:30 shifted to UTC day-of-week cleanly via Date.UTC(yearNum, monthNum - 1, day)
        const dow = new Date(Date.UTC(yearNum, monthNum - 1, day)).getUTCDay();
        const isWeekOff = WEEK_OFF_DAYS.includes(dow);
        if (!isWeekOff) workingDaysInMonth++;
        monthDates.push({
          dateStr,
          dayName: dayNames[dow],
          isWeekOff,
          isFuture: dateStr > todayIst,
        });
      }

      const summary: any[] = [];
      const daily: any[] = [];

      for (const u of users) {
        const uid = String(u._id);
        const createdIst = u.createdAt ? getIstDateString(new Date(u.createdAt)) : monthStart;

        let daysPresent = 0;
        let halfDays = 0;
        let absentDays = 0;
        let lateCount = 0;
        let earlyLogoutCount = 0;
        let totalWorkSeconds = 0;
        let totalActiveSeconds = 0;
        let totalIdleSeconds = 0;
        let prodSum = 0;
        let prodCount = 0;
        let clockInMinsSum = 0;
        let clockInCount = 0;
        let clockOutMinsSum = 0;
        let clockOutCount = 0;
        let firstLoginDate = '';
        let firstLoginTime = '';
        let lastLogoutDate = '';
        let lastLogoutTime = '';
        let missingLogoutDays = 0;
        let nextDayLogoutDays = 0;

        const userSessions = sessionsByUser.get(uid) || [];

        for (const d of monthDates) {
          const rec = attMap.get(`${uid}:${d.dateStr}`);
          const daySessions = userSessions.filter((s) => s.startDate === d.dateStr);
          const firstAppLoginTime = daySessions.length > 0 ? daySessions[0].startTime : '';
          const closedDaySessions = daySessions.filter((s) => s.endType !== 'Not closed' && s.endDate);
          const lastClosedSession = closedDaySessions.length > 0 ? closedDaySessions[closedDaySessions.length - 1] : null;
          const lastAppLogoutTime = lastClosedSession
            ? lastClosedSession.endDate !== d.dateStr
              ? `${formatIstDateDdMmmYyyy(lastClosedSession.endDate)} ${lastClosedSession.endTime}`
              : lastClosedSession.endTime
            : '';
          const appLogoutStatus = daySessions.length > 0 ? daySessions[daySessions.length - 1].endType : '';

          if (d.isWeekOff && !rec) {
            daily.push({
              date: d.dateStr,
              dateFormatted: formatIstDateDdMmmYyyy(d.dateStr),
              dayName: d.dayName,
              userId: uid,
              employeeName: u.name,
              employeeEmail: u.email,
              status: 'Week Off',
              loginDate: '',
              loginTime: '',
              loginTimeDisplay: '',
              logoutDate: '',
              logoutTime: '',
              logoutTimeDisplay: '',
              logoutStatus: '',
              firstLoginTime: '',
              lastLogoutTime: '',
              sessionCount: 0,
              appLogoutStatus: '',
              clockInIst: '',
              clockOutIst: '',
              sessionDuration: 0,
              sessionDurationFormatted: '0h 00m',
              totalDurationSeconds: 0,
              totalDurationFormatted: '0h 00m',
              totalDurationHours: 0,
              activeSeconds: 0,
              activeFormatted: '0h 00m',
              activeHours: 0,
              idleSeconds: 0,
              idleFormatted: '0h 00m',
              idleHours: 0,
              idlePercentage: 0,
              productivityScore: 0,
              isLate: false,
              isEarlyLogout: false,
              earlyOutFormatted: '-',
              totalDurationHHMM: '00:00',
              idleHHMM: '00:00',
            });
            continue;
          }

          if (!rec) {
            if (!d.isFuture && d.dateStr >= createdIst && u.status === 'active') {
              absentDays++;
              daily.push({
                date: d.dateStr,
                dateFormatted: formatIstDateDdMmmYyyy(d.dateStr),
                dayName: d.dayName,
                userId: uid,
                employeeName: u.name,
                employeeEmail: u.email,
                status: 'Absent',
                loginDate: '',
                loginTime: '',
                loginTimeDisplay: '',
                logoutDate: '',
                logoutTime: '',
                logoutTimeDisplay: '',
                logoutStatus: '',
                firstLoginTime: '',
                lastLogoutTime: '',
                sessionCount: 0,
                appLogoutStatus: '',
                clockInIst: '',
                clockOutIst: '',
                sessionDuration: 0,
                sessionDurationFormatted: '0h 00m',
                totalDurationSeconds: 0,
                totalDurationFormatted: '0h 00m',
                totalDurationHours: 0,
                activeSeconds: 0,
                activeFormatted: '0h 00m',
                activeHours: 0,
                idleSeconds: 0,
                idleFormatted: '0h 00m',
                idleHours: 0,
                idlePercentage: 0,
                productivityScore: 0,
                isLate: false,
                isEarlyLogout: false,
                earlyOutFormatted: '-',
                totalDurationHHMM: '00:00',
                idleHHMM: '00:00',
              });
            }
            continue;
          }

          const clockInDate = new Date(rec.clockIn);
          const clockOutDate = rec.clockOut ? new Date(rec.clockOut) : null;
          const loginDateStr = getIstDateString(clockInDate);
          const inHm = getIstHoursAndMinutes(clockInDate);
          const loginTime24 = `${String(inHm.hours).padStart(2, '0')}:${String(inHm.minutes).padStart(2, '0')}`;
          const loginTimeDisplay = formatIstTime12h(clockInDate);
          const inTotalMins = inHm.hours * 60 + inHm.minutes;
          const isLate = inTotalMins > lateCutoffMins;

          if (!firstLoginDate) {
            firstLoginDate = loginDateStr;
            firstLoginTime = loginTimeDisplay;
          }

          const isToday = d.dateStr === todayIst;
          const hasDistinctClockOut =
            Boolean(clockOutDate) && clockOutDate!.getTime() > clockInDate.getTime();
          const isStillActiveToday = isToday && Boolean(rec.isCurrentlyActive);

          let logoutDateStr = '';
          let logoutTime24 = '';
          let logoutTimeDisplay = '';
          let logoutStatus: 'Logged out' | 'Not recorded' | 'Still active' | 'Next day' = 'Not recorded';
          let clockOutIst = 'Not recorded';
          let isEarlyLogout = false;
          let earlyOutFormatted = '-';

          if (isStillActiveToday) {
            logoutStatus = 'Still active';
            clockOutIst = 'Still active';
          } else if (hasDistinctClockOut && clockOutDate) {
            logoutDateStr = getIstDateString(clockOutDate);
            const outHm = getIstHoursAndMinutes(clockOutDate);
            logoutTime24 = `${String(outHm.hours).padStart(2, '0')}:${String(outHm.minutes).padStart(2, '0')}`;
            logoutTimeDisplay = formatIstTime12h(clockOutDate);
            clockOutIst = logoutTimeDisplay;
            logoutStatus = logoutDateStr > loginDateStr ? 'Next day' : 'Logged out';
            if (logoutStatus === 'Next day') {
              nextDayLogoutDays++;
            }
            lastLogoutDate = logoutDateStr;
            lastLogoutTime = logoutTimeDisplay;

            const outTotalMins = outHm.hours * 60 + outHm.minutes;
            isEarlyLogout = logoutDateStr === loginDateStr && outTotalMins < earlyCutoffMins;
            if (isEarlyLogout) {
              earlyOutFormatted = formatDurationHHMM((earlyCutoffMins - outTotalMins) * 60);
            }
            clockOutMinsSum += outTotalMins;
            clockOutCount++;
          } else {
            missingLogoutDays++;
          }

          const sessionDuration =
            hasDistinctClockOut && clockOutDate
              ? Math.max(0, Math.round((clockOutDate.getTime() - clockInDate.getTime()) / 1000))
              : 0;
          const spanSeconds = sessionDuration > 0 ? sessionDuration : rec.totalWorkSeconds || 0;
          const activeSec = rec.totalActiveSeconds || 0;
          const idleSec = rec.totalIdleSeconds || 0;
          const rowActiveIdle = activeSec + idleSec;
          const rowIdlePct = rowActiveIdle > 0 ? Math.round((idleSec / rowActiveIdle) * 100) : 0;
          const prod = rec.productivityScore ?? 100;

          if (rec.status === 'half_day') {
            halfDays++;
          } else if (rec.status === 'absent') {
            absentDays++;
          } else {
            daysPresent++;
          }
          if (isLate) lateCount++;
          if (isEarlyLogout) earlyLogoutCount++;

          totalWorkSeconds += spanSeconds;
          totalActiveSeconds += activeSec;
          totalIdleSeconds += idleSec;
          prodSum += prod;
          prodCount++;
          clockInMinsSum += inTotalMins;
          clockInCount++;

          const statusLabel =
            rec.status === 'half_day'
              ? 'Half Day'
              : rec.status === 'absent'
              ? 'Absent'
              : 'Present';

          daily.push({
            date: d.dateStr,
            dateFormatted: formatIstDateDdMmmYyyy(d.dateStr),
            dayName: d.dayName,
            userId: uid,
            employeeName: u.name,
            employeeEmail: u.email,
            status: statusLabel,
            loginDate: loginDateStr,
            loginTime: loginTime24,
            loginTimeDisplay,
            logoutDate: logoutDateStr,
            logoutTime: logoutTime24,
            logoutTimeDisplay,
            logoutStatus,
            firstLoginTime: firstAppLoginTime,
            lastLogoutTime: lastAppLogoutTime,
            sessionCount: daySessions.length,
            appLogoutStatus,
            clockInIst: loginTimeDisplay,
            clockOutIst,
            sessionDuration,
            sessionDurationFormatted: formatDurationHm(sessionDuration),
            totalDurationSeconds: spanSeconds,
            totalDurationFormatted: formatDurationHm(spanSeconds),
            totalDurationHours: Number((spanSeconds / 3600).toFixed(2)),
            activeSeconds: activeSec,
            activeFormatted: formatDurationHm(activeSec),
            activeHours: Number((activeSec / 3600).toFixed(2)),
            idleSeconds: idleSec,
            idleFormatted: formatDurationHm(idleSec),
            idleHours: Number((idleSec / 3600).toFixed(2)),
            idlePercentage: rowIdlePct,
            productivityScore: prod,
            isLate,
            isEarlyLogout,
            earlyOutFormatted,
            totalDurationHHMM: formatDurationHHMM(spanSeconds),
            idleHHMM: formatDurationHHMM(idleSec),
          });
        }

        const totalTrackedDays = daysPresent + halfDays;
        const avgDailyActiveSeconds =
          totalTrackedDays > 0 ? Math.round(totalActiveSeconds / totalTrackedDays) : 0;
        const activePlusIdle = totalActiveSeconds + totalIdleSeconds;
        const idlePercentage =
          activePlusIdle > 0 ? Math.round((totalIdleSeconds / activePlusIdle) * 100) : 0;

        summary.push({
          userId: uid,
          name: u.name,
          email: u.email,
          role: u.role,
          workingDaysInMonth,
          daysPresent,
          halfDays,
          absentDays,
          lateCount,
          earlyLogoutCount,
          firstLoginDate,
          firstLoginTime,
          lastLogoutDate,
          lastLogoutTime,
          missingLogoutDays,
          nextDayLogoutDays,
          totalWorkSeconds,
          totalWorkFormatted: formatDurationHm(totalWorkSeconds),
          totalWorkHours: Number((totalWorkSeconds / 3600).toFixed(2)),
          totalActiveSeconds,
          totalActiveFormatted: formatDurationHm(totalActiveSeconds),
          totalActiveHours: Number((totalActiveSeconds / 3600).toFixed(2)),
          totalIdleSeconds,
          totalIdleFormatted: formatDurationHm(totalIdleSeconds),
          totalIdleHours: Number((totalIdleSeconds / 3600).toFixed(2)),
          avgDailyActiveSeconds,
          avgDailyActiveFormatted: formatDurationHm(avgDailyActiveSeconds),
          idlePercentage,
          averageProductivity: prodCount > 0 ? Math.round(prodSum / prodCount) : 0,
          averageClockInIst: clockInCount > 0 ? minutesToTime12h(clockInMinsSum / clockInCount) : '—',
          averageClockOutIst: clockOutCount > 0 ? minutesToTime12h(clockOutMinsSum / clockOutCount) : '—',
        });
      }

      daily.sort((a, b) => a.date.localeCompare(b.date) || a.employeeName.localeCompare(b.employeeName));

      logAuditEvent({
        organisationId: orgId,
        userId: req.user?.userId,
        actorEmail: req.user?.email,
        action: 'ATTENDANCE_EXPORTED',
        category: 'monitoring',
        severity: 'info',
        resourceType: 'Attendance',
        description: `Monthly attendance report exported for ${month} (${userIdParam || 'all'})`,
        details: { month, userId: userIdParam || 'all' },
        req,
      });

      res.json({
        success: true,
        data: {
          meta: {
            organisationName: org?.name || 'Organisation',
            month,
            generatedAtIst: formatIstDateTime12h(getServerNow()),
            generatedBy: req.user?.email || 'Admin',
            shiftSettings,
            weekOffDays: WEEK_OFF_DAYS.map((d) => dayNames[d]),
            truncated,
            hasAttendanceRecords: attendanceRecords.length > 0,
          },
          summary,
          daily,
          sessions,
        },
      });
    } catch (error) {
      logger.error(`Error generating monthly attendance report: ${(error as Error).message}`);
      res.status(500).json({
        success: false,
        message: 'Failed to generate monthly attendance report.',
        errorCode: 'INTERNAL_ERROR',
      });
    }
  }
);

// GET /api/v1/attendance/timesheets - Historical timesheets query
attendanceRouter.get('/timesheets', authenticateUser, tenantGuard, requirePermission('attendance.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const { startDate, endDate, userId } = req.query;

    const query: Record<string, unknown> = { organisationId: orgId };
    const effectivePerms = await resolveRequestPermissions(req);
    if (!effectivePerms.includes('attendance.view_all')) {
      query.userId = req.user?.userId;
    } else if (userId) {
      query.userId = userId;
    }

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
      orgId = payload.organisationId ?? undefined;
      targetUserId = payload.userId;
    } catch {}
  }

  if (targetUserId) {
    const userCheck = await checkUserSessionValidity(targetUserId);
    if (!userCheck.valid && userCheck.errorCode === 'ACCOUNT_INACTIVE') {
      return { orgId: undefined, computerId: undefined, targetUserId: undefined, inactiveBlocked: true };
    }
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
        idleEpisodeStartedAt: null,
        idleEpisodeAlertSent: false,
        status: isLate ? 'half_day' : 'present',
        lastSyncAt: now,
      });
    } else {
      // Re-activating or updating clockIn
      record.isCurrentlyActive = true;
      record.idleEpisodeStartedAt = null;
      record.idleEpisodeAlertSent = false;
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
        idleEpisodeStartedAt: null,
        idleEpisodeAlertSent: false,
        status: 'half_day',
        lastSyncAt: now,
      });
    } else {
      record.clockOut = now;
      record.isCurrentlyActive = false;
      record.idleEpisodeStartedAt = null;
      record.idleEpisodeAlertSent = false;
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
    const [record, orgCfg] = await Promise.all([
      Attendance.findOne({
        organisationId: orgId,
        userId,
        date: todayDate,
      }),
      getOrgAttendanceConfig(orgId),
    ]);

    res.json({
      success: true,
      serverTime: now.toISOString(),
      shiftTimings: orgCfg.shiftTimings,
      lunchBreak: {
        enabled: orgCfg.lunchEnabled,
        start: orgCfg.lunchStart,
        end: orgCfg.lunchEnd,
      },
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
