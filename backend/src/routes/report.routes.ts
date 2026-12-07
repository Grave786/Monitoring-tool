import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Attendance } from '../models/Attendance.js';
import { AppActivity } from '../models/AppActivity.js';
import { BrowserActivity } from '../models/BrowserActivity.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requireRoles } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

export const reportRouter = Router();

// Apply auth and tenant guards across all report routes
reportRouter.use(authenticateUser);
reportRouter.use(tenantGuard);
reportRouter.use(requireRoles('admin', 'manager', 'hr'));

const reportFilterSchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  userId: z.string().optional(),
  department: z.string().optional(),
  role: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

function getDefaultDateRange(): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 6); // past 7 days default
  return {
    startDate: start.toISOString().split('T')[0],
    endDate: end.toISOString().split('T')[0],
  };
}

// --------------------------------------------------------------------------
// GET /api/v1/reports/summary
// Returns high-level workforce metrics, category distributions & daily trends
// --------------------------------------------------------------------------
reportRouter.get('/summary', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const defaults = getDefaultDateRange();
    const startDate = (req.query.startDate as string) || defaults.startDate;
    const endDate = (req.query.endDate as string) || defaults.endDate;
    const userIdFilter = req.query.userId as string | undefined;
    const departmentFilter = req.query.department as string | undefined;

    // 1. Resolve relevant user IDs within organization
    const userQuery: any = { organisationId: orgId };
    if (departmentFilter && departmentFilter !== 'all') {
      userQuery.department = departmentFilter;
    }
    if (userIdFilter && mongoose.Types.ObjectId.isValid(userIdFilter)) {
      userQuery._id = new mongoose.Types.ObjectId(userIdFilter);
    }
    const matchingUsers = await User.find(userQuery, { _id: 1, name: 1, department: 1 }).lean();
    const targetUserIds = matchingUsers.map((u) => u._id);

    // If no users match, return empty metrics
    if (targetUserIds.length === 0) {
      res.json({
        success: true,
        data: {
          period: { startDate, endDate },
          metrics: {
            totalWorkSeconds: 0,
            totalActiveSeconds: 0,
            totalIdleSeconds: 0,
            productivityRate: 0,
            activeEmployees: 0,
            totalEmployees: 0,
            averageDailyActiveHours: 0,
            averageDailyTotalHours: 0,
          },
          dailyTrends: [],
          appCategories: [],
          topApps: [],
          topDomains: [],
        },
      });
      return;
    }

    // 2. Aggregate Attendance data for summary & daily trends
    const attendanceMatch = {
      organisationId: orgId,
      userId: { $in: targetUserIds },
      date: { $gte: startDate, $lte: endDate },
    };

    const attendanceAgg = await Attendance.aggregate([
      { $match: attendanceMatch },
      {
        $group: {
          _id: null,
          totalWorkSeconds: { $sum: '$totalWorkSeconds' },
          totalActiveSeconds: { $sum: '$totalActiveSeconds' },
          totalIdleSeconds: { $sum: '$totalIdleSeconds' },
          distinctUsers: { $addToSet: '$userId' },
          distinctDates: { $addToSet: '$date' },
          count: { $sum: 1 },
        },
      },
    ]);

    const summaryRecord = attendanceAgg[0] || {
      totalWorkSeconds: 0,
      totalActiveSeconds: 0,
      totalIdleSeconds: 0,
      distinctUsers: [],
      distinctDates: [],
      count: 0,
    };

    // Daily trends
    const dailyTrendsAgg = await Attendance.aggregate([
      { $match: attendanceMatch },
      {
        $group: {
          _id: '$date',
          activeSeconds: { $sum: '$totalActiveSeconds' },
          idleSeconds: { $sum: '$totalIdleSeconds' },
          workSeconds: { $sum: '$totalWorkSeconds' },
          activeEmployees: { $addToSet: '$userId' },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const dailyTrends = dailyTrendsAgg.map((item) => ({
      date: item._id,
      activeHours: Number((item.activeSeconds / 3600).toFixed(2)),
      idleHours: Number((item.idleSeconds / 3600).toFixed(2)),
      totalHours: Number((item.workSeconds / 3600).toFixed(2)),
      employeeCount: item.activeEmployees.length,
      productivityScore:
        item.workSeconds > 0
          ? Math.round((item.activeSeconds / item.workSeconds) * 100)
          : 0,
    }));

    // 3. Aggregate AppActivity data (categories & top apps)
    const appMatch = {
      organisationId: orgId,
      userId: { $in: targetUserIds },
      date: { $gte: startDate, $lte: endDate },
    };

    const appCategoriesAgg = await AppActivity.aggregate([
      { $match: appMatch },
      {
        $group: {
          _id: '$category',
          durationSeconds: { $sum: '$activeDurationSeconds' },
          count: { $sum: 1 },
        },
      },
      { $sort: { durationSeconds: -1 } },
    ]);

    const totalAppSeconds = appCategoriesAgg.reduce(
      (acc, c) => acc + (c.durationSeconds || 0),
      0
    );

    const appCategories = appCategoriesAgg.map((c) => ({
      category: c._id || 'other',
      durationSeconds: c.durationSeconds,
      hours: Number((c.durationSeconds / 3600).toFixed(2)),
      percentage: totalAppSeconds > 0
        ? Math.round((c.durationSeconds / totalAppSeconds) * 100)
        : 0,
    }));

    const topAppsAgg = await AppActivity.aggregate([
      { $match: appMatch },
      {
        $group: {
          _id: '$processName',
          appName: { $first: '$appName' },
          category: { $first: '$category' },
          isProductive: { $first: '$isProductive' },
          durationSeconds: { $sum: '$activeDurationSeconds' },
          sessionsCount: { $sum: 1 },
        },
      },
      { $sort: { durationSeconds: -1 } },
      { $limit: 10 },
    ]);

    const topApps = topAppsAgg.map((a) => ({
      processName: a._id,
      appName: a.appName || a._id,
      category: a.category || 'other',
      isProductive: a.isProductive ?? true,
      durationSeconds: a.durationSeconds,
      hours: Number((a.durationSeconds / 3600).toFixed(2)),
      percentage: totalAppSeconds > 0
        ? Math.round((a.durationSeconds / totalAppSeconds) * 100)
        : 0,
    }));

    // 4. Aggregate BrowserActivity data (top domains)
    const browserMatch = {
      organisationId: orgId,
      userId: { $in: targetUserIds },
      date: { $gte: startDate, $lte: endDate },
    };

    const topDomainsAgg = await BrowserActivity.aggregate([
      { $match: browserMatch },
      {
        $group: {
          _id: '$domain',
          category: { $first: '$category' },
          isProductive: { $first: '$isProductive' },
          durationSeconds: { $sum: '$activeDurationSeconds' },
          visitCount: { $sum: '$visitCount' },
        },
      },
      { $sort: { durationSeconds: -1 } },
      { $limit: 10 },
    ]);

    const totalBrowserSeconds = topDomainsAgg.reduce(
      (acc, d) => acc + (d.durationSeconds || 0),
      0
    );

    const topDomains = topDomainsAgg.map((d) => ({
      domain: d._id,
      category: d.category || 'browsing',
      isProductive: d.isProductive ?? true,
      durationSeconds: d.durationSeconds,
      hours: Number((d.durationSeconds / 3600).toFixed(2)),
      visitCount: d.visitCount,
      percentage: totalBrowserSeconds > 0
        ? Math.round((d.durationSeconds / totalBrowserSeconds) * 100)
        : 0,
    }));

    // Productivity metrics calculation
    const totalWorkSeconds = summaryRecord.totalWorkSeconds || 0;
    const totalActiveSeconds = summaryRecord.totalActiveSeconds || 0;
    const totalIdleSeconds = summaryRecord.totalIdleSeconds || 0;
    const productivityRate =
      totalWorkSeconds > 0
        ? Math.round((totalActiveSeconds / totalWorkSeconds) * 100)
        : 0;

    const daysCount = summaryRecord.distinctDates.length || 1;
    const activeEmpCount = summaryRecord.distinctUsers.length || 0;
    const totalEmpCount = matchingUsers.length;

    const avgDailyActiveHours =
      activeEmpCount > 0 && daysCount > 0
        ? Number((totalActiveSeconds / 3600 / daysCount / activeEmpCount).toFixed(2))
        : 0;
    const avgDailyTotalHours =
      activeEmpCount > 0 && daysCount > 0
        ? Number((totalWorkSeconds / 3600 / daysCount / activeEmpCount).toFixed(2))
        : 0;

    res.json({
      success: true,
      data: {
        period: { startDate, endDate },
        metrics: {
          totalWorkSeconds,
          totalActiveSeconds,
          totalIdleSeconds,
          totalWorkHours: Number((totalWorkSeconds / 3600).toFixed(1)),
          totalActiveHours: Number((totalActiveSeconds / 3600).toFixed(1)),
          totalIdleHours: Number((totalIdleSeconds / 3600).toFixed(1)),
          productivityRate,
          activeEmployees: activeEmpCount,
          totalEmployees: totalEmpCount,
          averageDailyActiveHours: avgDailyActiveHours,
          averageDailyTotalHours: avgDailyTotalHours,
        },
        dailyTrends,
        appCategories,
        topApps,
        topDomains,
      },
    });
  } catch (error) {
    logger.error('Failed to aggregate workforce report summary', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to aggregate workforce summary analytics.',
      errorCode: 'REPORT_SUMMARY_ERROR',
    });
  }
});

// --------------------------------------------------------------------------
// GET /api/v1/reports/employees
// Returns employee-by-employee productivity & attendance performance
// --------------------------------------------------------------------------
reportRouter.get('/employees', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const defaults = getDefaultDateRange();
    const startDate = (req.query.startDate as string) || defaults.startDate;
    const endDate = (req.query.endDate as string) || defaults.endDate;
    const departmentFilter = req.query.department as string | undefined;
    const roleFilter = req.query.role as string | undefined;
    const search = req.query.search as string | undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    // 1. Build User Filter
    const userFilter: any = { organisationId: orgId };
    if (departmentFilter && departmentFilter !== 'all') {
      userFilter.department = departmentFilter;
    }
    if (roleFilter && roleFilter !== 'all') {
      userFilter.role = roleFilter;
    }
    if (search && search.trim()) {
      userFilter.$or = [
        { name: { $regex: search.trim(), $options: 'i' } },
        { email: { $regex: search.trim(), $options: 'i' } },
        { designation: { $regex: search.trim(), $options: 'i' } },
      ];
    }

    const totalUsers = await User.countDocuments(userFilter);
    const users = await User.find(userFilter)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const userIds = users.map((u) => u._id);

    // 2. Aggregate Attendance for these users in period
    const attendanceRecords = await Attendance.aggregate([
      {
        $match: {
          organisationId: orgId,
          userId: { $in: userIds },
          date: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$userId',
          daysPresent: { $sum: 1 },
          totalWorkSeconds: { $sum: '$totalWorkSeconds' },
          totalActiveSeconds: { $sum: '$totalActiveSeconds' },
          totalIdleSeconds: { $sum: '$totalIdleSeconds' },
          latestSync: { $max: '$lastSyncAt' },
        },
      },
    ]);

    const attendanceMap = new Map<string, any>();
    attendanceRecords.forEach((r) => {
      attendanceMap.set(r._id.toString(), r);
    });

    // 3. Find top app for each user
    const topAppsByUser = await AppActivity.aggregate([
      {
        $match: {
          organisationId: orgId,
          userId: { $in: userIds },
          date: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: { userId: '$userId', appName: '$appName' },
          durationSeconds: { $sum: '$activeDurationSeconds' },
        },
      },
      { $sort: { durationSeconds: -1 } },
      {
        $group: {
          _id: '$_id.userId',
          topApp: { $first: '$_id.appName' },
          appDurationSeconds: { $first: '$durationSeconds' },
        },
      },
    ]);

    const topAppMap = new Map<string, string>();
    topAppsByUser.forEach((item) => {
      topAppMap.set(item._id.toString(), item.topApp);
    });

    // 4. Construct response list
    const employeeData = users.map((u) => {
      const uidStr = u._id.toString();
      const att = attendanceMap.get(uidStr);
      const topApp = topAppMap.get(uidStr) || '—';

      const workSec = att?.totalWorkSeconds || 0;
      const activeSec = att?.totalActiveSeconds || 0;
      const idleSec = att?.totalIdleSeconds || 0;
      const score = workSec > 0 ? Math.round((activeSec / workSec) * 100) : 0;

      return {
        id: uidStr,
        name: u.name,
        email: u.email,
        role: u.role,
        department: u.department || 'General',
        designation: u.designation || 'Staff',
        status: u.status,
        daysPresent: att?.daysPresent || 0,
        totalWorkHours: Number((workSec / 3600).toFixed(1)),
        activeHours: Number((activeSec / 3600).toFixed(1)),
        idleHours: Number((idleSec / 3600).toFixed(1)),
        productivityScore: score,
        topApp,
        lastActiveAt: att?.latestSync || u.lastLoginAt,
      };
    });

    res.json({
      success: true,
      data: employeeData,
      pagination: {
        total: totalUsers,
        page,
        limit,
        totalPages: Math.ceil(totalUsers / limit),
      },
    });
  } catch (error) {
    logger.error('Failed to fetch employee performance report', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve employee workforce reports.',
      errorCode: 'EMPLOYEE_REPORT_ERROR',
    });
  }
});

// --------------------------------------------------------------------------
// GET /api/v1/reports/export/csv
// Generates CSV download for timesheets, employee performance, or activities
// --------------------------------------------------------------------------
reportRouter.get('/export/csv', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId!);
    const defaults = getDefaultDateRange();
    const type = (req.query.type as string) || 'timesheets';
    const startDate = (req.query.startDate as string) || defaults.startDate;
    const endDate = (req.query.endDate as string) || defaults.endDate;
    const departmentFilter = req.query.department as string | undefined;

    // Resolve matching users
    const userQuery: any = { organisationId: orgId };
    if (departmentFilter && departmentFilter !== 'all') {
      userQuery.department = departmentFilter;
    }
    const matchingUsers = await User.find(userQuery).lean();
    const userMap = new Map<string, any>();
    matchingUsers.forEach((u) => userMap.set(u._id.toString(), u));
    const targetUserIds = matchingUsers.map((u) => u._id);

    let csvContent = '\uFEFF'; // UTF-8 BOM for Microsoft Excel compatibility
    let filename = `workforce-report-${type}-${startDate}-to-${endDate}.csv`;

    const escapeCsv = (str: any): string => {
      if (str === null || str === undefined) return '""';
      const val = String(str).replace(/"/g, '""');
      return `"${val}"`;
    };

    if (type === 'timesheets') {
      // Export day-by-day employee timesheet logs
      const records = await Attendance.find({
        organisationId: orgId,
        userId: { $in: targetUserIds },
        date: { $gte: startDate, $lte: endDate },
      })
        .sort({ date: -1, clockIn: -1 })
        .lean();

      csvContent += [
        'Date',
        'Employee Name',
        'Email',
        'Department',
        'Clock In',
        'Clock Out',
        'Total Work Hours',
        'Active Hours',
        'Idle Hours',
        'Productivity Rate (%)',
        'Status',
      ].join(',') + '\n';

      for (const rec of records) {
        const u = userMap.get(rec.userId.toString());
        const totalHrs = (rec.totalWorkSeconds / 3600).toFixed(2);
        const activeHrs = (rec.totalActiveSeconds / 3600).toFixed(2);
        const idleHrs = (rec.totalIdleSeconds / 3600).toFixed(2);
        const prod = rec.totalWorkSeconds > 0
          ? Math.round((rec.totalActiveSeconds / rec.totalWorkSeconds) * 100)
          : 0;

        csvContent += [
          escapeCsv(rec.date),
          escapeCsv(u?.name || 'Unknown'),
          escapeCsv(u?.email || 'N/A'),
          escapeCsv(u?.department || 'General'),
          escapeCsv(rec.clockIn ? new Date(rec.clockIn).toLocaleTimeString() : 'N/A'),
          escapeCsv(rec.clockOut ? new Date(rec.clockOut).toLocaleTimeString() : 'N/A'),
          escapeCsv(totalHrs),
          escapeCsv(activeHrs),
          escapeCsv(idleHrs),
          escapeCsv(`${prod}%`),
          escapeCsv(rec.status || 'present'),
        ].join(',') + '\n';
      }
    } else if (type === 'applications') {
      // Export application activity log
      const appLogs = await AppActivity.find({
        organisationId: orgId,
        userId: { $in: targetUserIds },
        date: { $gte: startDate, $lte: endDate },
      })
        .sort({ date: -1, activeDurationSeconds: -1 })
        .limit(2000)
        .lean();

      csvContent += [
        'Date',
        'Employee Name',
        'Email',
        'Application Name',
        'Process Name',
        'Window Title',
        'Category',
        'Productive?',
        'Duration (Minutes)',
        'Last Active',
      ].join(',') + '\n';

      for (const log of appLogs) {
        const u = userMap.get(log.userId.toString());
        const mins = (log.activeDurationSeconds / 60).toFixed(1);
        csvContent += [
          escapeCsv(log.date),
          escapeCsv(u?.name || 'Unknown'),
          escapeCsv(u?.email || 'N/A'),
          escapeCsv(log.appName),
          escapeCsv(log.processName),
          escapeCsv(log.windowTitle),
          escapeCsv(log.category),
          escapeCsv(log.isProductive ? 'Yes' : 'No'),
          escapeCsv(mins),
          escapeCsv(log.lastActiveAt ? new Date(log.lastActiveAt).toLocaleString() : 'N/A'),
        ].join(',') + '\n';
      }
    } else if (type === 'browsing') {
      // Export web & browsing activity log
      const browserLogs = await BrowserActivity.find({
        organisationId: orgId,
        userId: { $in: targetUserIds },
        date: { $gte: startDate, $lte: endDate },
      })
        .sort({ date: -1, activeDurationSeconds: -1 })
        .limit(2000)
        .lean();

      csvContent += [
        'Date',
        'Employee Name',
        'Email',
        'Browser',
        'Domain',
        'Page Title',
        'Category',
        'Productive?',
        'Duration (Minutes)',
        'Visit Count',
        'Last Active',
      ].join(',') + '\n';

      for (const log of browserLogs) {
        const u = userMap.get(log.userId.toString());
        const mins = (log.activeDurationSeconds / 60).toFixed(1);
        csvContent += [
          escapeCsv(log.date),
          escapeCsv(u?.name || 'Unknown'),
          escapeCsv(u?.email || 'N/A'),
          escapeCsv(log.browserName),
          escapeCsv(log.domain),
          escapeCsv(log.pageTitle),
          escapeCsv(log.category),
          escapeCsv(log.isProductive ? 'Yes' : 'No'),
          escapeCsv(mins),
          escapeCsv(log.visitCount),
          escapeCsv(log.lastActiveAt ? new Date(log.lastActiveAt).toLocaleString() : 'N/A'),
        ].join(',') + '\n';
      }
    } else {
      // Aggregate employee performance summary
      const attendanceRecords = await Attendance.aggregate([
        {
          $match: {
            organisationId: orgId,
            userId: { $in: targetUserIds },
            date: { $gte: startDate, $lte: endDate },
          },
        },
        {
          $group: {
            _id: '$userId',
            daysPresent: { $sum: 1 },
            totalWorkSeconds: { $sum: '$totalWorkSeconds' },
            totalActiveSeconds: { $sum: '$totalActiveSeconds' },
            totalIdleSeconds: { $sum: '$totalIdleSeconds' },
          },
        },
      ]);

      const attMap = new Map<string, any>();
      attendanceRecords.forEach((r) => attMap.set(r._id.toString(), r));

      csvContent += [
        'Employee Name',
        'Email',
        'Department',
        'Designation',
        'Role',
        'Status',
        'Days Present',
        'Total Work Hours',
        'Active Hours',
        'Idle Hours',
        'Productivity Rate (%)',
      ].join(',') + '\n';

      for (const u of matchingUsers) {
        const att = attMap.get(u._id.toString());
        const workSec = att?.totalWorkSeconds || 0;
        const activeSec = att?.totalActiveSeconds || 0;
        const idleSec = att?.totalIdleSeconds || 0;
        const prod = workSec > 0 ? Math.round((activeSec / workSec) * 100) : 0;

        csvContent += [
          escapeCsv(u.name),
          escapeCsv(u.email),
          escapeCsv(u.department || 'General'),
          escapeCsv(u.designation || 'Staff'),
          escapeCsv(u.role),
          escapeCsv(u.status),
          escapeCsv(att?.daysPresent || 0),
          escapeCsv((workSec / 3600).toFixed(2)),
          escapeCsv((activeSec / 3600).toFixed(2)),
          escapeCsv((idleSec / 3600).toFixed(2)),
          escapeCsv(`${prod}%`),
        ].join(',') + '\n';
      }
    }

    logAuditEvent({
      req,
      action: 'REPORT_EXPORTED',
      category: 'monitoring',
      severity: 'info',
      resourceType: 'Report',
      description: `Exported ${type} workforce report from ${startDate} to ${endDate}`,
      details: { type, startDate, endDate, department: departmentFilter || 'all' },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvContent);
  } catch (error) {
    logger.error('Failed to export CSV workforce report', { error });
    res.status(500).json({
      success: false,
      message: 'Failed to generate CSV export.',
      errorCode: 'EXPORT_CSV_ERROR',
    });
  }
});
