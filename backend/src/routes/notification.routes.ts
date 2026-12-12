import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Notification } from '../models/Notification.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { logger } from '../utils/logger.js';

export const notificationRouter = Router();

notificationRouter.use(authenticateUser);

const listQuerySchema = z.object({
  unread: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// GET /api/v1/notifications - List notifications for the authenticated user
notificationRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification query parameters.',
        errors: parsed.error.format(),
      });
      return;
    }

    const recipientObjectId = new mongoose.Types.ObjectId(userId);
    const filter: Record<string, unknown> = {
      recipientUserId: recipientObjectId,
      dismissedAt: null,
    };
    if (parsed.data.unread === 'true') {
      filter.readAt = null;
    }

    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .limit(parsed.data.limit)
        .select('type employeeId employeeName idleMinutes message createdAt readAt')
        .lean(),
      Notification.countDocuments({
        recipientUserId: recipientObjectId,
        dismissedAt: null,
        readAt: null,
      }),
    ]);

    res.json({
      success: true,
      unreadCount,
      data: notifications.map((n) => ({
        id: String(n._id),
        type: n.type,
        employeeId: String(n.employeeId),
        employeeName: n.employeeName,
        idleMinutes: n.idleMinutes,
        message: n.message,
        createdAt: n.createdAt,
        readAt: n.readAt,
      })),
    });
  } catch (error) {
    logger.error(`Error fetching notifications: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve notifications.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/notifications/read-all - Mark all notifications read for token user
notificationRouter.post('/read-all', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const now = new Date();
    const result = await Notification.updateMany(
      {
        recipientUserId: new mongoose.Types.ObjectId(userId),
        dismissedAt: null,
        readAt: null,
      },
      { $set: { readAt: now } }
    );

    res.json({
      success: true,
      data: {
        updatedCount: result.modifiedCount ?? 0,
      },
    });
  } catch (error) {
    logger.error(`Error marking all notifications read: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to mark notifications as read.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/notifications/clear-all - Dismiss all notifications for token user
notificationRouter.post('/clear-all', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }

    const now = new Date();
    const recipientObjectId = new mongoose.Types.ObjectId(userId);

    const [unreadDismissed, readDismissed] = await Promise.all([
      Notification.updateMany(
        { recipientUserId: recipientObjectId, dismissedAt: null, readAt: null },
        { $set: { dismissedAt: now, readAt: now } }
      ),
      Notification.updateMany(
        { recipientUserId: recipientObjectId, dismissedAt: null, readAt: { $ne: null } },
        { $set: { dismissedAt: now } }
      ),
    ]);

    res.json({
      success: true,
      data: {
        clearedCount: (unreadDismissed.modifiedCount ?? 0) + (readDismissed.modifiedCount ?? 0),
      },
    });
  } catch (error) {
    logger.error(`Error clearing notifications: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to clear notifications.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/notifications/:id/dismiss - Dismiss single notification for token user
notificationRouter.post('/:id/dismiss', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const { id } = req.params;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification id.',
        errorCode: 'VALIDATION_ERROR',
      });
      return;
    }

    const doc = await Notification.findOne({
      _id: new mongoose.Types.ObjectId(id),
      recipientUserId: new mongoose.Types.ObjectId(userId),
      dismissedAt: null,
    });

    if (!doc) {
      res.status(404).json({
        success: false,
        message: 'Notification not found.',
        errorCode: 'NOTIFICATION_NOT_FOUND',
      });
      return;
    }

    const now = new Date();
    doc.dismissedAt = now;
    if (!doc.readAt) {
      doc.readAt = now;
    }
    await doc.save();

    res.json({
      success: true,
      data: {
        id: String(doc._id),
        dismissedAt: doc.dismissedAt,
        readAt: doc.readAt,
      },
    });
  } catch (error) {
    logger.error(`Error dismissing notification: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to dismiss notification.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});

// POST /api/v1/notifications/:id/read - Mark single notification read for token user
notificationRouter.post('/:id/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const { id } = req.params;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'UNAUTHORIZED',
      });
      return;
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification id.',
        errorCode: 'VALIDATION_ERROR',
      });
      return;
    }

    const updated = await Notification.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(id),
        recipientUserId: new mongoose.Types.ObjectId(userId),
      },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();

    if (!updated) {
      res.status(404).json({
        success: false,
        message: 'Notification not found.',
        errorCode: 'NOTIFICATION_NOT_FOUND',
      });
      return;
    }

    res.json({
      success: true,
      data: {
        id: String(updated._id),
        readAt: updated.readAt,
      },
    });
  } catch (error) {
    logger.error(`Error marking notification read: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to mark notification as read.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
});
