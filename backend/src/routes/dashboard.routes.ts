import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Attendance } from '../models/Attendance.js';
import { AppActivity } from '../models/AppActivity.js';
import { BrowserActivity } from '../models/BrowserActivity.js';
import { Computer } from '../models/Computer.js';
import { Screenshot } from '../models/Screenshot.js';
import { SystemEvent } from '../models/SystemEvent.js';
import { User } from '../models/User.js';
import { Organisation } from '../models/Organisation.js';
import { getOrganisationMembers } from '../utils/orgMembers.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { getIstDateString, parseIstDateRange, isInLunchWindow } from '../utils/istTime.js';
import { getPresignedScreenshotUrl, isSpacesObjectKey } from '../services/spaces.service.js';
import { logger } from '../utils/logger.js';

export const dashboardRouter = Router();

dashboardRouter.use(authenticateUser);
dashboardRouter.use(tenantGuard);
dashboardRouter.use(requirePermission('dashboard.view'));

const dashboardQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

function shiftIstDate(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000+05:30`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return getIstDateString(dt);
}

// GET /api/v1/dashboard/summary - Aggregated tenant-scoped dashboard metrics
dashboardRouter.get('/summary', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const role = req.user?.role || 'employee';
    const isOrgWide = role === 'admin' || role === 'manager' || role === 'hr';
    const canViewScreenshots = role === 'admin' || role === 'manager';
    const selfUserId = req.user?.userId && mongoose.Types.ObjectId.isValid(req.user.userId)
      ? new mongoose.Types.ObjectId(req.user.userId)
      : null;

    if (!isOrgWide && !selfUserId) {
      res.status(401).json({
        success: false,
        message: 'Invalid user context.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const parsed = dashboardQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid dashboard query parameters.',
        errors: parsed.error.format(),
      });
      return;
    }

    let range;
    try {
      range = parseIstDateRange(parsed.data.from, parsed.data.to, 31);
    } catch (rangeErr) {
      res.status(400).json({
        success: false,
        message: (rangeErr as Error).message,
        errorCode: 'INVALID_DATE_RANGE',
      });
      return;
    }

    const todayIst = getIstDateString();
    const chartFromIst = shiftIstDate(todayIst, -6);
    const dateFilter = range.from === range.to ? range.from : { $gte: range.from, $lte: range.to };
    const userScopeFilter = isOrgWide ? {} : { userId: selfUserId! };

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const [
      totalEmployees,
      rangeAttendance,
      todayAttendance,
      sevenDayAttendanceAgg,
      onlineDevices,
      topAppsAgg,
      appCategoryAgg,
      topDomainsAgg,
      recentEvents,
      rawScreenshots,
    ] = await Promise.all([
      isOrgWide
        ? getOrganisationMembers(orgId!, { status: 'active' }).then((m) => m.length)
        : Promise.resolve(1),

      Attendance.find({
        organisationId: orgId,
        date: dateFilter,
        ...userScopeFilter,
      })
        .select('userId date clockIn clockOut totalActiveSeconds totalIdleSeconds totalWorkSeconds productivityScore status isCurrentlyActive lastSyncAt')
        .lean(),

      Attendance.find({
        organisationId: orgId,
        date: todayIst,
        ...userScopeFilter,
      })
        .populate('userId', 'name email role department')
        .populate('computerId', 'computerName telemetry lastHeartbeatAt status')
        .sort({ clockIn: 1 })
        .limit(25)
        .lean(),

      Attendance.aggregate([
        {
          $match: {
            organisationId: orgId,
            date: { $gte: chartFromIst, $lte: todayIst },
            ...userScopeFilter,
          },
        },
        {
          $group: {
            _id: { date: '$date', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),

      Computer.find({
        organisationId: orgId,
        ...(isOrgWide ? {} : { assignedUserId: selfUserId! }),
        lastHeartbeatAt: { $gte: fiveMinutesAgo },
      })
        .populate('assignedUserId', 'name email')
        .select('computerName osPlatform status lastHeartbeatAt telemetry assignedUserId monitoringLevel')
        .sort({ lastHeartbeatAt: -1 })
        .lean(),

      AppActivity.aggregate([
        {
          $match: {
            organisationId: orgId,
            date: dateFilter,
            ...userScopeFilter,
          },
        },
        {
          $group: {
            _id: '$processName',
            appName: { $first: '$appName' },
            category: { $first: '$category' },
            isProductive: { $first: '$isProductive' },
            totalSeconds: { $sum: '$activeDurationSeconds' },
          },
        },
        { $sort: { totalSeconds: -1 } },
        { $limit: 8 },
      ]),

      AppActivity.aggregate([
        {
          $match: {
            organisationId: orgId,
            date: dateFilter,
            ...userScopeFilter,
          },
        },
        {
          $group: {
            _id: '$category',
            isProductive: { $first: '$isProductive' },
            totalSeconds: { $sum: '$activeDurationSeconds' },
          },
        },
        { $sort: { totalSeconds: -1 } },
      ]),

      BrowserActivity.aggregate([
        {
          $match: {
            organisationId: orgId,
            date: dateFilter,
            ...userScopeFilter,
          },
        },
        {
          $group: {
            _id: '$domain',
            browserName: { $first: '$browserName' },
            category: { $first: '$category' },
            isProductive: { $first: '$isProductive' },
            totalSeconds: { $sum: '$activeDurationSeconds' },
          },
        },
        { $sort: { totalSeconds: -1 } },
        { $limit: 8 },
      ]),

      SystemEvent.find({
        organisationId: orgId,
        eventTimestamp: { $gte: range.fromUtc, $lte: range.toUtc },
        ...userScopeFilter,
      })
        .populate('userId', 'name email')
        .populate('computerId', 'computerName')
        .sort({ eventTimestamp: -1 })
        .limit(8)
        .lean(),

      canViewScreenshots
        ? Screenshot.find({
            organisationId: orgId,
            date: dateFilter,
            isArchived: false,
          })
            .populate('userId', 'name email')
            .sort({ timestamp: -1 })
            .limit(6)
            .lean()
        : Promise.resolve([]),
    ]);

    // Aggregate KPI metrics for the selected range
    const distinctPresentUsers = new Set<string>();
    let lateOrHalfDayCount = 0;
    let totalActiveSeconds = 0;
    let totalIdleSeconds = 0;
    let totalWorkSeconds = 0;
    let productivitySum = 0;

    for (const rec of rangeAttendance) {
      distinctPresentUsers.add(String(rec.userId));
      if (rec.status === 'half_day') lateOrHalfDayCount++;
      totalActiveSeconds += rec.totalActiveSeconds || 0;
      totalIdleSeconds += rec.totalIdleSeconds || 0;
      totalWorkSeconds += rec.totalWorkSeconds || 0;
      productivitySum += rec.productivityScore ?? 100;
    }

    const avgProductivity =
      rangeAttendance.length > 0 ? Math.round(productivitySum / rangeAttendance.length) : 0;
    const idleShare =
      totalWorkSeconds > 0 ? Math.round((totalIdleSeconds / totalWorkSeconds) * 100) : 0;

    // Build 7-day attendance chart series (always 7 IST days)
    const chartMap = new Map<string, { present: number; halfDay: number; absent: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = shiftIstDate(todayIst, -i);
      chartMap.set(d, { present: 0, halfDay: 0, absent: 0 });
    }
    for (const row of sevenDayAttendanceAgg) {
      const entry = chartMap.get(row._id?.date);
      if (!entry) continue;
      if (row._id.status === 'half_day') {
        entry.halfDay += row.count;
      } else if (row._id.status === 'absent') {
        entry.absent += row.count;
      } else {
        entry.present += row.count;
      }
    }
    const attendanceChart = Array.from(chartMap.entries()).map(([date, counts]) => ({
      date,
      present: counts.present,
      halfDay: counts.halfDay,
      absent: Math.max(0, totalEmployees - counts.present - counts.halfDay),
    }));

    // Build live status list from today's attendance + recent computer heartbeats
    const liveStatus = todayAttendance
      .filter((r) => r.lastSyncAt && new Date(r.lastSyncAt) > fiveMinutesAgo)
      .map((r) => {
        const u = r.userId as unknown as { _id?: string; name?: string; email?: string } | null;
        const c = r.computerId as unknown as {
          computerName?: string;
          telemetry?: { activeWindow?: string };
        } | null;
        return {
          id: String(r._id),
          userName: u?.name || 'Employee',
          userEmail: u?.email || '',
          computerName: c?.computerName || 'Workstation',
          isCurrentlyActive: Boolean(r.isCurrentlyActive),
          activeWindow: c?.telemetry?.activeWindow || '',
          lastSeenAt: r.lastSyncAt,
        };
      });

    // Attach presigned URLs for legacy spaces screenshots if needed
    const recentScreenshots = await Promise.all(
      rawScreenshots.map(async (s: any) => {
        if (s.publicUrl) return s;
        if (s.storageProvider === 'spaces' || isSpacesObjectKey(s.filePath)) {
          try {
            const signedUrl = await getPresignedScreenshotUrl(s.filePath, 120);
            return { ...s, signedUrl };
          } catch {
            return s;
          }
        }
        return s;
      })
    );

    const todayList = todayAttendance.map((r) => {
      const u = r.userId as unknown as { name?: string; email?: string; department?: string } | null;
      return {
        id: String(r._id),
        userName: u?.name || 'Employee',
        userEmail: u?.email || '',
        department: u?.department || '',
        clockIn: r.clockIn,
        status: r.status,
      };
    });

    res.json({
      success: true,
      data: {
        range: { from: range.from, to: range.to, todayIst },
        scope: isOrgWide ? 'organisation' : 'self',
        permissions: { canViewScreenshots, isOrgWide },
        kpis: {
          presentCount: distinctPresentUsers.size,
          totalEmployees,
          onlineDevicesCount: onlineDevices.length,
          lateOrHalfDayCount,
          totalActiveSeconds,
          averageProductivity: avgProductivity,
          idleShare,
        },
        attendanceChart,
        todayAttendance: todayList,
        topApplications: topAppsAgg.map((a) => ({
          processName: a._id,
          appName: a.appName,
          category: a.category,
          isProductive: Boolean(a.isProductive),
          totalSeconds: a.totalSeconds,
        })),
        categoryBreakdown: appCategoryAgg.map((c) => ({
          category: c._id,
          isProductive: Boolean(c.isProductive),
          totalSeconds: c.totalSeconds,
        })),
        topDomains: topDomainsAgg.map((d) => ({
          domain: d._id,
          browserName: d.browserName,
          category: d.category,
          isProductive: Boolean(d.isProductive),
          totalSeconds: d.totalSeconds,
        })),
        liveStatus,
        recentEvents,
        recentScreenshots,
      },
    });
  } catch (error) {
    logger.error('Failed to build dashboard summary', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to load dashboard summary.',
      errorCode: 'DASHBOARD_SUMMARY_ERROR',
    });
  }
});

// GET /api/v1/dashboard/idle-now - Employees currently idle in the organisation
dashboardRouter.get('/idle-now', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const role = (req.user?.role || 'employee').trim().toLowerCase();
    const canViewOrgDashboard = role === 'admin' || role === 'manager' || role === 'hr';

    if (!canViewOrgDashboard) {
      res.status(403).json({
        success: false,
        message: 'Forbidden. You do not have permission to view organisation idle status.',
        errorCode: 'INSUFFICIENT_PERMISSIONS',
      });
      return;
    }

    const now = new Date();
    const todayIst = getIstDateString(now);
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);

    const [org, members, freshComputers, todayIdleAttendance] = await Promise.all([
      Organisation.findById(orgId).select('settings').lean(),
      getOrganisationMembers(orgId, { status: 'active' }),
      Computer.find({
        organisationId: orgId,
        status: { $ne: 'revoked' },
        lastHeartbeatAt: { $gte: fiveMinutesAgo },
        assignedUserId: { $ne: null },
      })
        .select('assignedUserId computerName lastHeartbeatAt')
        .sort({ lastHeartbeatAt: -1 })
        .lean(),
      Attendance.find({
        organisationId: orgId,
        date: todayIst,
        isCurrentlyActive: false,
        idleEpisodeStartedAt: { $ne: null },
      })
        .select('userId idleEpisodeStartedAt lastSyncAt')
        .lean(),
    ]);

    const idleThresholdSeconds = org?.settings?.idleThresholdSeconds ?? 180;
    const extraMinutes = Number((org?.settings as any)?.idleAlertExtraMinutes ?? 10);
    const extendedLimitSeconds = idleThresholdSeconds + extraMinutes * 60;
    const lunchBreakActive = isInLunchWindow(org?.settings, now);
    const lunchBreak = {
      enabled: Boolean(org?.settings?.lunchEnabled),
      start: org?.settings?.lunchStart || '13:00',
      end: org?.settings?.lunchEnd || '14:00',
    };

    if (lunchBreakActive) {
      res.json({
        success: true,
        data: {
          idleThresholdSeconds,
          extendedLimitSeconds,
          lunchBreakActive: true,
          lunchBreak,
          employees: [],
        },
      });
      return;
    }

    const lunchEndUtc =
      lunchBreak.enabled && lunchBreak.end
        ? new Date(`${todayIst}T${lunchBreak.end}:00.000+05:30`)
        : null;
    const isAfterLunchEnd = Boolean(
      lunchEndUtc && !Number.isNaN(lunchEndUtc.getTime()) && now.getTime() >= lunchEndUtc.getTime()
    );

    const memberMap = new Map(members.map((m) => [m.id, m]));
    const computerByUser = new Map<string, { computerName: string; lastHeartbeatAt?: Date }>();
    for (const comp of freshComputers) {
      const uid = comp.assignedUserId ? String(comp.assignedUserId) : '';
      if (uid && !computerByUser.has(uid)) {
        computerByUser.set(uid, {
          computerName: comp.computerName,
          lastHeartbeatAt: comp.lastHeartbeatAt,
        });
      }
    }

    const idleEmployees: {
      id: string;
      userId: string;
      name: string;
      email: string;
      role: string;
      department?: string;
      computerName: string;
      idleSince: string;
      idleMinutes: number;
      isExtended: boolean;
    }[] = [];

    for (const rec of todayIdleAttendance) {
      const uid = String(rec.userId);
      const member = memberMap.get(uid);
      const comp = computerByUser.get(uid);
      if (!member || !comp || !rec.idleEpisodeStartedAt) continue;

      let idleSinceDate = new Date(rec.idleEpisodeStartedAt);
      if (isAfterLunchEnd && lunchEndUtc && idleSinceDate.getTime() < lunchEndUtc.getTime()) {
        idleSinceDate = lunchEndUtc;
      }
      const idleSeconds = Math.max(0, Math.floor((now.getTime() - idleSinceDate.getTime()) / 1000));
      if (idleSeconds < idleThresholdSeconds) continue;

      idleEmployees.push({
        id: uid,
        userId: uid,
        name: member.name,
        email: member.email,
        role: member.role,
        department: member.department,
        computerName: comp.computerName,
        idleSince: idleSinceDate.toISOString(),
        idleMinutes: Math.max(1, Math.floor(idleSeconds / 60)),
        isExtended: idleSeconds >= extendedLimitSeconds,
      });
    }

    idleEmployees.sort((a, b) => b.idleMinutes - a.idleMinutes);

    res.json({
      success: true,
      data: {
        idleThresholdSeconds,
        extendedLimitSeconds,
        lunchBreakActive: false,
        lunchBreak,
        employees: idleEmployees,
      },
    });
  } catch (error) {
    logger.error('Failed to load currently idle employees', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to load currently idle employees.',
      errorCode: 'DASHBOARD_IDLE_NOW_ERROR',
    });
  }
});
