import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { BrowserActivity, BrowserCategory, SupportedBrowser } from '../models/BrowserActivity.js';
import { Computer } from '../models/Computer.js';
import { User } from '../models/User.js';
import { getOrganisationMemberMap, checkUserSessionValidity } from '../utils/orgMembers.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logger } from '../utils/logger.js';
import { getServerNow, getIstDateString, parseIstDateRange, escapeRegex } from '../utils/istTime.js';

export const browserActivityRouter = Router();

// Helper to sanitize domain: extract hostname, remove protocols, ports, and query parameters
export function sanitizeDomain(rawDomain: string): string {
  if (!rawDomain) return 'unknown';
  let clean = rawDomain.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\//i, '');
  clean = clean.replace(/^www\./i, '');
  clean = clean.split('/')[0];
  clean = clean.split(':')[0];
  clean = clean.split('?')[0];
  return clean || 'unknown';
}

const browserItemSchema = z.object({
  browserName: z.enum([
    'Google Chrome',
    'Microsoft Edge',
    'Mozilla Firefox',
    'Brave',
    'Other',
  ] as [SupportedBrowser, ...SupportedBrowser[]]).default('Google Chrome'),
  domain: z.string().min(1),
  pageTitle: z.string().min(1),
  durationSeconds: z.number().min(0).max(300).default(0),
  category: z
    .enum([
      'productivity',
      'communication',
      'browsing',
      'entertainment',
      'utilities',
      'other',
    ] as [BrowserCategory, ...BrowserCategory[]])
    .optional(),
  isProductive: z.boolean().optional(),
  date: z.string().optional(),
  userId: z.string().optional(),
});

const syncBrowserSchema = z.union([
  browserItemSchema,
  z.array(browserItemSchema),
]);

// POST /api/v1/browser-activity/sync - Ingests active browser tab & domain telemetry
browserActivityRouter.post('/sync', async (req: Request, res: Response): Promise<void> => {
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
        message: 'Authentication required to ingest browser telemetry.',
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

    const parseResult = syncBrowserSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid browser telemetry payload.',
        errors: parseResult.error.format(),
      });
      return;
    }

    const items = Array.isArray(parseResult.data) ? parseResult.data : [parseResult.data];
    const now = getServerNow();
    const todayStr = getIstDateString(now);

    // If userId not determined from computer assignment, try resolving from active user in org
    if (!targetUserId) {
      const firstUser = await User.findOne({
        organisationId: orgId,
        $or: [{ status: 'active' }, { isActive: true }],
      }).select('_id');
      if (firstUser) {
        targetUserId = firstUser._id.toString();
      } else {
        res.status(400).json({
          success: false,
          message: 'No associated employee user found for organisation.',
        });
        return;
      }
    }

    const operations = items.map((item) => {
      const effectiveDate = todayStr;
      const cleanDomain = sanitizeDomain(item.domain);
      const isProductive = item.isProductive !== undefined ? item.isProductive : true;
      const category = item.category || 'browsing';

      return {
        updateOne: {
          filter: {
            organisationId: new mongoose.Types.ObjectId(orgId),
            userId: new mongoose.Types.ObjectId(item.userId || targetUserId),
            date: effectiveDate,
            browserName: item.browserName,
            domain: cleanDomain,
          },
          update: {
            $set: {
              pageTitle: item.pageTitle.slice(0, 500),
              category,
              isProductive,
              lastActiveAt: now,
              computerId: computerId || undefined,
            },
            $inc: {
              activeDurationSeconds: item.durationSeconds,
              visitCount: 1,
            },
            $setOnInsert: {
              createdAt: now,
            },
          },
          upsert: true,
        },
      };
    });

    if (operations.length > 0) {
      await BrowserActivity.bulkWrite(operations, { ordered: false });
    }

    res.status(200).json({
      success: true,
      message: `Successfully synchronized ${items.length} browser telemetry record(s).`,
      count: items.length,
    });
  } catch (err: unknown) {
    logger.error('Error in /api/v1/browser-activity/sync:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to synchronize browser telemetry.',
    });
  }
});

const browserQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  date: z.string().optional(),
  userId: z.string().optional(),
  category: z.string().optional(),
  browser: z.string().optional(),
  search: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

// GET /api/v1/browser-activity/today - Returns aggregate browser usage for date range
browserActivityRouter.get(
  '/today',
  authenticateUser,
  tenantGuard,
  requirePermission('browser.view'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const orgId = req.organisationId;
      const parsedQuery = browserQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        res.status(400).json({
          success: false,
          message: 'Invalid browser filter parameters.',
          errors: parsedQuery.error.format(),
        });
        return;
      }

      const { from, to, date, userId, category, browser, search } = parsedQuery.data;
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

      const filter: Record<string, any> = {
        organisationId: new mongoose.Types.ObjectId(orgId),
        date: range.from === range.to ? range.from : { $gte: range.from, $lte: range.to },
      };

      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        filter.userId = new mongoose.Types.ObjectId(userId);
      }
      if (category && category !== 'all') {
        filter.category = category;
      }
      if (browser && browser !== 'all') {
        filter.browserName = browser;
      }
      if (search && search.trim()) {
        const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
        const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: search.trim() });
        const orClauses: Record<string, unknown>[] = [
          { domain: safeRegex },
          { pageTitle: safeRegex },
          { browserName: safeRegex },
        ];
        if (matchedUserIds.length > 0) {
          orClauses.push({ userId: { $in: matchedUserIds } });
        }
        filter.$or = orClauses;
      }

      const activities = await BrowserActivity.find(filter)
        .populate('userId', 'name email department')
        .populate('computerId', 'computerName osPlatform')
        .sort({ activeDurationSeconds: -1 })
        .lean();

      let totalBrowserTimeSeconds = 0;
      let productiveDurationSeconds = 0;
      let unproductiveDurationSeconds = 0;

      const categoryMap = new Map<string, { totalSeconds: number; count: number }>();
      const browserMap = new Map<string, { totalSeconds: number; count: number }>();

      for (const act of activities) {
        totalBrowserTimeSeconds += act.activeDurationSeconds;
        if (act.isProductive) {
          productiveDurationSeconds += act.activeDurationSeconds;
        } else {
          unproductiveDurationSeconds += act.activeDurationSeconds;
        }

        const catData = categoryMap.get(act.category) || { totalSeconds: 0, count: 0 };
        catData.totalSeconds += act.activeDurationSeconds;
        catData.count += 1;
        categoryMap.set(act.category, catData);

        const bData = browserMap.get(act.browserName) || { totalSeconds: 0, count: 0 };
        bData.totalSeconds += act.activeDurationSeconds;
        bData.count += 1;
        browserMap.set(act.browserName, bData);
      }

      const productivityPercentage =
        totalBrowserTimeSeconds > 0
          ? Math.round((productiveDurationSeconds / totalBrowserTimeSeconds) * 100)
          : 100;

      const categoryBreakdown = Array.from(categoryMap.entries()).map(([category, data]) => ({
        category,
        totalSeconds: data.totalSeconds,
        count: data.count,
      }));

      const browserBreakdown = Array.from(browserMap.entries()).map(([browserName, data]) => ({
        browserName,
        totalSeconds: data.totalSeconds,
        count: data.count,
      }));

      res.status(200).json({
        success: true,
        data: {
          date: range.from === range.to ? range.from : `${range.from} to ${range.to}`,
          from: range.from,
          to: range.to,
          summary: {
            totalBrowserTimeSeconds,
            productiveDurationSeconds,
            unproductiveDurationSeconds,
            productivityPercentage,
            uniqueDomainsCount: activities.length,
          },
          topDomains: activities.slice(0, 20),
          categoryBreakdown,
          browserBreakdown,
        },
      });
    } catch (err: unknown) {
      logger.error('Error fetching today browser activities:', err);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve browser activity summary.',
      });
    }
  }
);

// GET /api/v1/browser-activity/timeline - Real-time stream of web activity
browserActivityRouter.get(
  '/timeline',
  authenticateUser,
  tenantGuard,
  requirePermission('browser.view'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const orgId = req.organisationId;
      const parsedQuery = browserQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        res.status(400).json({
          success: false,
          message: 'Invalid browser timeline filter parameters.',
          errors: parsedQuery.error.format(),
        });
        return;
      }

      const { from, to, date, userId, category, browser, search } = parsedQuery.data;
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
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 10, 150);

      const filter: Record<string, any> = {
        organisationId: new mongoose.Types.ObjectId(orgId),
        date: range.from === range.to ? range.from : { $gte: range.from, $lte: range.to },
      };

      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        filter.userId = new mongoose.Types.ObjectId(userId);
      }
      if (category && category !== 'all') {
        filter.category = category;
      }
      if (browser && browser !== 'all') {
        filter.browserName = browser;
      }
      if (search && search.trim()) {
        const safeRegex = { $regex: escapeRegex(search.trim()), $options: 'i' };
        const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: search.trim() });
        const orClauses: Record<string, unknown>[] = [
          { domain: safeRegex },
          { pageTitle: safeRegex },
          { browserName: safeRegex },
        ];
        if (matchedUserIds.length > 0) {
          orClauses.push({ userId: { $in: matchedUserIds } });
        }
        filter.$or = orClauses;
      }

      const [total, timeline] = await Promise.all([
        BrowserActivity.countDocuments(filter),
        BrowserActivity.find(filter)
          .populate('userId', 'name email department')
          .populate('computerId', 'computerName osPlatform')
          .sort({ lastActiveAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
      ]);

      const pagination = buildPaginationMeta(total, page, limit);

      res.status(200).json({
        success: true,
        data: timeline,
        pagination,
      });
    } catch (err: unknown) {
      logger.error('Error in /api/v1/browser-activity/timeline:', err);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve browser activity timeline.',
      });
    }
  }
);
