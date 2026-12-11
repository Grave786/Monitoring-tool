import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { AppActivity, AppCategory } from '../models/AppActivity.js';
import { Computer } from '../models/Computer.js';
import { User } from '../models/User.js';
import { getOrganisationMemberMap, checkUserSessionValidity } from '../utils/orgMembers.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logger } from '../utils/logger.js';
import { getServerNow, getIstDateString, parseIstDateRange, escapeRegex } from '../utils/istTime.js';

export const appActivityRouter = Router();

const activityItemSchema = z.object({
  appName: z.string().min(1),
  processName: z.string().min(1),
  windowTitle: z.string().min(1),
  durationSeconds: z.number().min(0).max(300).default(0),
  category: z
    .enum([
      'development',
      'communication',
      'productivity',
      'browsing',
      'entertainment',
      'utilities',
      'other',
    ] as [AppCategory, ...AppCategory[]])
    .optional(),
  isProductive: z.boolean().optional(),
  date: z.string().optional(),
  userId: z.string().optional(),
});

const syncActivitySchema = z.union([
  activityItemSchema,
  z.array(activityItemSchema),
]);

// POST /api/v1/app-activity/sync - Ingests active application and window title slices
appActivityRouter.post('/sync', async (req: Request, res: Response): Promise<void> => {
  try {
    const token = (req.headers['x-device-token'] as string) || 
      (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);

    let orgId: string | undefined = undefined;
    let computerId: mongoose.Types.ObjectId | undefined = undefined;
    let targetUserId: string | undefined = undefined;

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
      if (computer.assignedUserId) {
        targetUserId = computer.assignedUserId.toString();
      }
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      const { verifyAccessToken } = await import('../utils/auth.js');
      try {
        const payload = verifyAccessToken(req.headers.authorization.split(' ')[1]);
        orgId = payload.organisationId ?? undefined;
        targetUserId = payload.userId;
      } catch {
        res.status(401).json({ success: false, message: 'Invalid token.' });
        return;
      }
    }

    if (!orgId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required to ingest application activity.',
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

    const parsed = syncActivitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid activity payload format',
        errors: parsed.error.format(),
      });
      return;
    }

    const rawList = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
    const now = getServerNow();
    const today = getIstDateString(now);

    // Fallback user if unassigned
    if (!targetUserId) {
      const defaultUser = await User.findOne({ organisationId: orgId, status: 'active' });
      if (defaultUser) targetUserId = defaultUser._id.toString();
    }

    let processedCount = 0;

    for (const item of rawList) {
      const uId = item.userId || targetUserId;
      if (!uId) continue;

      const itemDate = today;

      await AppActivity.findOneAndUpdate(
        {
          organisationId: orgId,
          userId: uId,
          date: itemDate,
          processName: item.processName,
          windowTitle: item.windowTitle,
        },
        {
          $setOnInsert: {
            appName: item.appName,
            computerId,
          },
          $inc: { activeDurationSeconds: item.durationSeconds },
          $set: {
            category: item.category || 'other',
            isProductive: item.isProductive !== undefined ? item.isProductive : true,
            lastActiveAt: now,
          },
        },
        { upsert: true, new: true }
      );
      processedCount++;
    }

    res.json({
      success: true,
      message: `Processed ${processedCount} application activity slices.`,
      data: { processedCount },
    });
  } catch (error) {
    logger.error(`Error syncing app activity: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to sync application activity.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

const appActivityQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  date: z.string().optional(),
  userId: z.string().optional(),
  category: z.string().optional(),
  isProductive: z.enum(['true', 'false']).optional(),
  processName: z.string().optional(),
  search: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

// GET /api/v1/app-activity/today - Aggregated analytics for application usage
appActivityRouter.get('/today', authenticateUser, tenantGuard, requirePermission('activity.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.organisationId);
    const parsedQuery = appActivityQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid application activity filter parameters.',
        errors: parsedQuery.error.format(),
      });
      return;
    }

    const { from, to, date, userId, category, isProductive, search } = parsedQuery.data;
    let range;
    try {
      range = parseIstDateRange(from || date, to || date, 31);
    } catch (rangeErr) {
      res.status(400).json({
        success: false,
        message: (rangeErr as Error).message,
        errorCode: 'INVALID_DATE_RANGE',
      });
      return;
    }

    const matchFilter: Record<string, unknown> = {
      organisationId: orgId,
      date: range.from === range.to ? range.from : { $gte: range.from, $lte: range.to },
    };
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      matchFilter.userId = new mongoose.Types.ObjectId(userId);
    }
    if (category && category !== 'all') {
      matchFilter.category = category;
    }
    if (isProductive !== undefined) {
      matchFilter.isProductive = isProductive === 'true';
    }
    if (search && search.trim()) {
      const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: search.trim() });
      const orClauses: Record<string, unknown>[] = [
        { appName: safeRegex },
        { windowTitle: safeRegex },
        { processName: safeRegex },
      ];
      if (matchedUserIds.length > 0) {
        orClauses.push({ userId: { $in: matchedUserIds } });
      }
      matchFilter.$or = orClauses;
    }

    // Aggregated top applications by active duration
    const allApps = await AppActivity.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: '$processName',
          appName: { $first: '$appName' },
          category: { $first: '$category' },
          isProductive: { $first: '$isProductive' },
          totalDurationSeconds: { $sum: '$activeDurationSeconds' },
          windowTitlesCount: { $sum: 1 },
        },
      },
      { $sort: { totalDurationSeconds: -1 } },
    ]);
    const topApps = allApps.slice(0, 15);

    // Aggregated category breakdown
    const categoryStats = await AppActivity.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: '$category',
          totalSeconds: { $sum: '$activeDurationSeconds' },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalSeconds: -1 } },
    ]);

    let totalDurationSeconds = 0;
    let productiveDurationSeconds = 0;

    for (const app of allApps) {
      totalDurationSeconds += app.totalDurationSeconds;
      if (app.isProductive) {
        productiveDurationSeconds += app.totalDurationSeconds;
      }
    }

    const productivityRate =
      totalDurationSeconds > 0
        ? Math.round((productiveDurationSeconds / totalDurationSeconds) * 100)
        : 100;

    res.json({
      success: true,
      data: {
        date: range.from === range.to ? range.from : `${range.from} to ${range.to}`,
        from: range.from,
        to: range.to,
        summary: {
          totalAppTimeSeconds: totalDurationSeconds,
          productiveDurationSeconds,
          unproductiveDurationSeconds: totalDurationSeconds - productiveDurationSeconds,
          productivityPercentage: productivityRate,
          uniqueAppsCount: topApps.length,
        },
        topApplications: topApps.map((a) => ({
          processName: a._id,
          appName: a.appName,
          category: a.category,
          isProductive: a.isProductive,
          activeDurationSeconds: a.totalDurationSeconds,
          windowTitlesCount: a.windowTitlesCount,
        })),
        categoryBreakdown: categoryStats.map((c) => ({
          category: c._id,
          totalSeconds: c.totalSeconds,
          count: c.count,
        })),
      },
    });
  } catch (error) {
    logger.error(`Error querying today app activity: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve application activity.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// GET /api/v1/app-activity/timeline - Detailed window title logs with filtering
appActivityRouter.get('/timeline', authenticateUser, tenantGuard, requirePermission('activity.view'), async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.organisationId;
    const parsedQuery = appActivityQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid timeline filter parameters.',
        errors: parsedQuery.error.format(),
      });
      return;
    }

    const { from, to, date, userId, processName, category, isProductive, search } = parsedQuery.data;
    const { page, limit: limitNum, skip } = parsePagination(req.query as Record<string, unknown>, 10, 300);
    let range;
    try {
      range = parseIstDateRange(from || date, to || date, 31);
    } catch (rangeErr) {
      res.status(400).json({
        success: false,
        message: (rangeErr as Error).message,
        errorCode: 'INVALID_DATE_RANGE',
      });
      return;
    }

    const query: Record<string, unknown> = {
      organisationId: orgId,
      date: range.from === range.to ? range.from : { $gte: range.from, $lte: range.to },
    };

    if (userId && mongoose.Types.ObjectId.isValid(userId)) query.userId = userId;
    if (processName) query.processName = processName;
    if (category && category !== 'all') query.category = category;
    if (isProductive !== undefined) query.isProductive = isProductive === 'true';
    if (search && search.trim()) {
      const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
      const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: search.trim() });
      const orClauses: Record<string, unknown>[] = [
        { appName: safeRegex },
        { windowTitle: safeRegex },
        { processName: safeRegex },
      ];
      if (matchedUserIds.length > 0) {
        orClauses.push({ userId: { $in: matchedUserIds } });
      }
      query.$or = orClauses;
    }

    const [total, logs] = await Promise.all([
      AppActivity.countDocuments(query),
      AppActivity.find(query)
        .populate('userId', 'name email department')
        .populate('computerId', 'computerName osPlatform')
        .sort({ activeDurationSeconds: -1, lastActiveAt: -1 })
        .skip(skip)
        .limit(limitNum),
    ]);

    const pagination = buildPaginationMeta(total, page, limitNum);

    res.json({
      success: true,
      data: logs,
      meta: { count: logs.length, ...pagination },
      pagination,
    });
  } catch (error) {
    logger.error(`Error querying activity timeline: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve activity timeline.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
