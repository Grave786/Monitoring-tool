import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { Screenshot } from '../models/Screenshot.js';
import { Computer } from '../models/Computer.js';
import { User } from '../models/User.js';
import { getOrganisationMemberMap, checkUserSessionValidity } from '../utils/orgMembers.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { tenantGuard } from '../middlewares/tenantGuard.middleware.js';
import { requirePermission } from '../middlewares/rbac.middleware.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';
import { verifyAccessToken } from '../utils/auth.js';
import { getServerNow, getIstDateString, parseIstDateRange, escapeRegex } from '../utils/istTime.js';
import {
  uploadScreenshotToSpaces,
  deleteScreenshotFromSpaces,
  getPresignedScreenshotUrl,
  getPublicScreenshotUrl,
  isSpacesObjectKey,
  saveLocalScreenshotCopy,
  deleteLocalScreenshotCopy,
} from '../services/spaces.service.js';

export const screenshotRouter = Router();

// Base storage directory for isolated screenshot storage (REQ-034)
const STORAGE_ROOT = path.join(process.cwd(), 'storage', 'screenshots');

// Ensure base storage directory exists
if (!fs.existsSync(STORAGE_ROOT)) {
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
}

const uploadScreenshotSchema = z.object({
  imageBase64: z.string().min(1),
  mimeType: z.enum(['image/webp', 'image/jpeg', 'image/png']).default('image/webp'),
  width: z.number().positive().default(1920),
  height: z.number().positive().default(1080),
  activeWindow: z.string().default('Desktop Session'),
  activeProcess: z.string().default('explorer.exe'),
  timestamp: z.string().optional(),
});

// POST /api/v1/screenshots/upload - Ingests compressed screenshot from Level 2 agent (REQ-009, REQ-010, REQ-034)
screenshotRouter.post('/upload', async (req: Request, res: Response): Promise<void> => {
  try {
    const token = (req.headers['x-device-token'] as string) ||
      (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);

    let orgId: string | undefined = undefined;
    let computerId: mongoose.Types.ObjectId | undefined = undefined;
    let targetUserId: string | undefined = undefined;
    let monitoringLevel: 'level_1' | 'level_2' = 'level_2';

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
      monitoringLevel = computer.monitoringLevel;

      if (computer.assignedUserId) {
        targetUserId = computer.assignedUserId.toString();
      }
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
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
        message: 'Authentication required to upload screenshots.',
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

    // Policy Gate (REQ-010 & REQ-019): Level 1 policy strictly forbids screenshots
    if (monitoringLevel === 'level_1') {
      res.status(403).json({
        success: false,
        message: 'Screenshots are prohibited under Monitoring Level 1 privacy policy.',
        errorCode: 'MONITORING_LEVEL_RESTRICTED',
      });
      return;
    }

    const parseResult = uploadScreenshotSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid screenshot upload payload.',
        errors: parseResult.error.format(),
      });
      return;
    }

    const { imageBase64, mimeType, width, height, activeWindow, activeProcess } = parseResult.data;

    // Resolve target user if not explicitly mapped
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

    // Clean base64 buffer
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const fileSizeBytes = buffer.length;

    const now = getServerNow();
    const effectiveDate = getIstDateString(now);

    const ext = mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const filename = `${crypto.randomUUID()}.${ext}`;
    const objectKey = `uploads/digitalocean/screenshots/${orgId}/${effectiveDate}/${filename}`;
    const publicUrl = getPublicScreenshotUrl(objectKey);

    // Save local mirror copy first, then upload public-read object to DigitalOcean Spaces
    await saveLocalScreenshotCopy(objectKey, buffer);
    try {
      await uploadScreenshotToSpaces({
        key: objectKey,
        body: buffer,
        contentType: mimeType,
      });
    } catch (uploadErr) {
      await deleteLocalScreenshotCopy(objectKey).catch((cleanupErr) => {
        logger.warn(`Failed to clean up local screenshot copy ${objectKey}: ${(cleanupErr as Error).message}`);
      });
      throw uploadErr;
    }

    const screenshot = await Screenshot.create({
      organisationId: new mongoose.Types.ObjectId(orgId),
      userId: new mongoose.Types.ObjectId(targetUserId),
      computerId: computerId || undefined,
      date: effectiveDate,
      timestamp: now,
      filePath: objectKey,
      publicUrl,
      storageProvider: 'spaces',
      mimeType,
      fileSizeBytes,
      width,
      height,
      activeWindow: activeWindow.slice(0, 500),
      activeProcess,
      monitoringLevel: 'level_2',
    });

    res.status(201).json({
      success: true,
      message: 'Screenshot captured and stored successfully.',
      data: {
        id: screenshot._id,
        timestamp: screenshot.timestamp,
        fileSizeBytes: screenshot.fileSizeBytes,
        dimensions: { width: screenshot.width, height: screenshot.height },
        activeWindow: screenshot.activeWindow,
        activeProcess: screenshot.activeProcess,
      },
    });
  } catch (err: unknown) {
    logger.error('Error uploading screenshot:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to upload screenshot.',
    });
  }
});

const screenshotQuerySchema = z.object({
  userId: z.string().optional(),
  date: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  processName: z.string().optional(),
  search: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

// GET /api/v1/screenshots - Retrieves paginated screenshot gallery (Admin & Manager only)
screenshotRouter.get(
  '/',
  authenticateUser,
  tenantGuard,
  requirePermission('screenshots.view'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const orgId = req.organisationId;
      const parsedQuery = screenshotQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        res.status(400).json({
          success: false,
          message: 'Invalid screenshot filter parameters.',
          errors: parsedQuery.error.format(),
        });
        return;
      }

      const { userId, date, from, to, processName, search, page = '1', limit = '10' } = parsedQuery.data;

      const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 10));
      const skip = (pageNum - 1) * limitNum;

      const filter: Record<string, any> = {
        organisationId: new mongoose.Types.ObjectId(orgId),
        isArchived: false,
      };

      if (from || to || date) {
        let range;
        try {
          range = parseIstDateRange(from || date, to || date, 7);
        } catch (rangeErr) {
          res.status(400).json({
            success: false,
            message: (rangeErr as Error).message,
            errorCode: 'INVALID_DATE_RANGE',
          });
          return;
        }
        filter.date = range.from === range.to ? range.from : { $gte: range.from, $lte: range.to };
      }

      if (userId && mongoose.Types.ObjectId.isValid(String(userId))) {
        filter.userId = new mongoose.Types.ObjectId(String(userId));
      }
      if (processName && processName.trim()) {
        filter.activeProcess = { $regex: escapeRegex(String(processName).trim()), $options: 'i' };
      }
      if (search && search.trim()) {
        const safeRegex = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
        const { memberIds: matchedUserIds } = await getOrganisationMemberMap(orgId!, { search: String(search).trim() });
        const orClauses: Record<string, unknown>[] = [
          { activeWindow: safeRegex },
          { activeProcess: safeRegex },
        ];
        if (matchedUserIds.length > 0) {
          orClauses.push({ userId: { $in: matchedUserIds } });
        }
        filter.$or = orClauses;
      }

      const [totalCount, screenshots] = await Promise.all([
        Screenshot.countDocuments(filter),
        Screenshot.find(filter)
          .populate('userId', 'name email department')
          .populate('computerId', 'computerName osPlatform')
          .sort({ timestamp: -1 })
          .skip(skip)
          .limit(limitNum)
          .lean(),
      ]);

      const screenshotsWithUrls = await Promise.all(
        screenshots.map(async (s) => {
          if (s.publicUrl) {
            return s;
          }
          if (s.storageProvider === 'spaces' || isSpacesObjectKey(s.filePath)) {
            try {
              const signedUrl = await getPresignedScreenshotUrl(s.filePath, 120);
              return { ...s, signedUrl };
            } catch (signErr) {
              logger.warn(`Failed to generate signed URL for screenshot ${s._id}: ${(signErr as Error).message}`);
            }
          }
          return s;
        })
      );

      res.status(200).json({
        success: true,
        data: screenshotsWithUrls,
        pagination: {
          total: totalCount,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
          hasMore: pageNum * limitNum < totalCount,
        },
      });
    } catch (err: unknown) {
      logger.error('Error querying screenshots:', err);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve screenshots.',
      });
    }
  }
);

// GET /api/v1/screenshots/:id/image - Secure image binary delivery (enforces tenant data isolation)
screenshotRouter.get('/:id/image', async (req: Request, res: Response): Promise<void> => {
  try {
    let orgId: string | undefined = undefined;

    // Support Authorization header or query param token for direct <img> loading
    const authHeader = req.headers.authorization;
    const queryToken = req.query.token as string | undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : queryToken;

    if (!token) {
      res.status(401).json({ success: false, message: 'Authentication required to view screenshot.' });
      return;
    }

    try {
      const payload = verifyAccessToken(token);
      if (!['admin', 'manager'].includes(payload.role)) {
        res.status(403).json({
          success: false,
          message: `Forbidden. Your role '${payload.role}' lacks sufficient privileges. Required: [admin, manager]`,
          errorCode: 'INSUFFICIENT_PERMISSIONS',
        });
        return;
      }
      orgId = payload.organisationId ?? undefined;
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
      return;
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid screenshot ID.' });
      return;
    }

    const screenshot = await Screenshot.findOne({
      _id: id,
      organisationId: new mongoose.Types.ObjectId(orgId),
    });

    if (!screenshot) {
      res.status(404).json({ success: false, message: 'Screenshot not found.' });
      return;
    }

    if (screenshot.publicUrl) {
      res.redirect(302, screenshot.publicUrl);
      return;
    }

    if (screenshot.storageProvider === 'spaces' || isSpacesObjectKey(screenshot.filePath)) {
      const signedUrl = await getPresignedScreenshotUrl(screenshot.filePath, 120);
      res.redirect(302, signedUrl);
      return;
    }

    const absolutePath = path.isAbsolute(screenshot.filePath)
      ? screenshot.filePath
      : path.join(process.cwd(), screenshot.filePath);

    if (!fs.existsSync(absolutePath)) {
      res.status(404).json({ success: false, message: 'Screenshot file unavailable on disk.' });
      return;
    }

    res.setHeader('Content-Type', screenshot.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=86400'); // 1 day client cache
    res.sendFile(absolutePath);
  } catch (err: unknown) {
    logger.error('Error delivering screenshot image:', err);
    res.status(500).json({ success: false, message: 'Failed to deliver screenshot image.' });
  }
});

// DELETE /api/v1/screenshots/:id - Delete screenshot record and file
screenshotRouter.delete(
  '/:id',
  authenticateUser,
  tenantGuard,
  requirePermission('screenshots.delete'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const orgId = req.organisationId;
      const { id } = req.params;

      const screenshot = await Screenshot.findOne({
        _id: id,
        organisationId: new mongoose.Types.ObjectId(orgId),
      });

      if (!screenshot) {
        res.status(404).json({ success: false, message: 'Screenshot not found.' });
        return;
      }

      if (screenshot.storageProvider === 'spaces' || isSpacesObjectKey(screenshot.filePath)) {
        await deleteScreenshotFromSpaces(screenshot.filePath);
        await deleteLocalScreenshotCopy(screenshot.filePath);
      } else {
        const absolutePath = path.isAbsolute(screenshot.filePath)
          ? screenshot.filePath
          : path.join(process.cwd(), screenshot.filePath);

        if (fs.existsSync(absolutePath)) {
          try {
            await fs.promises.unlink(absolutePath);
          } catch (unlinkErr) {
            logger.warn(`Could not delete file from disk: ${unlinkErr}`);
          }
        }
      }

      await Screenshot.deleteOne({ _id: id });

      logAuditEvent({
        req,
        action: 'SCREENSHOT_DELETED',
        category: 'monitoring',
        severity: 'warning',
        resourceType: 'Screenshot',
        resourceId: id,
        description: `Permanently deleted employee workstation screenshot [${id}]`,
        details: { targetUserId: screenshot.userId?.toString(), date: screenshot.date },
      });

      res.status(200).json({
        success: true,
        message: 'Screenshot deleted successfully.',
      });
    } catch (err: unknown) {
      logger.error('Error deleting screenshot:', err);
      res.status(500).json({ success: false, message: 'Failed to delete screenshot.' });
    }
  }
);
