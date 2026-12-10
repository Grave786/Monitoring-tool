import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { Organisation } from '../models/Organisation.js';
import { Screenshot } from '../models/Screenshot.js';
import { SystemEvent } from '../models/SystemEvent.js';
import { AppActivity } from '../models/AppActivity.js';
import { BrowserActivity } from '../models/BrowserActivity.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';
import {
  deleteScreenshotFromSpaces,
  deleteLocalScreenshotCopy,
  isSpacesObjectKey,
} from './spaces.service.js';

const SCREENSHOT_RETENTION_DAYS = 7;

let cronTimer: NodeJS.Timeout | null = null;

export interface RetentionStatus {
  retentionDays: number;
  cutoffDate: string;
  counts: {
    screenshots: number;
    estimatedBytes: number;
    estimatedMb: number;
    systemEvents: number;
    appActivities: number;
    browserActivities: number;
  };
}

export interface PurgeResult {
  organisationId: string;
  organisationName: string;
  retentionDays: number;
  cutoffDate: string;
  purged: {
    screenshots: number;
    bytesFreed: number;
    mbFreed: number;
    systemEvents: number;
    appActivities: number;
    browserActivities: number;
  };
}

// --------------------------------------------------------------------------
// 1. Diagnostics: calculate records eligible for retention cleanup
// --------------------------------------------------------------------------
export async function getTenantRetentionStatus(
  orgId: string | mongoose.Types.ObjectId
): Promise<RetentionStatus> {
  const org = await Organisation.findById(orgId);
  if (!org) {
    throw new Error('Organisation not found');
  }

  const retentionDays = Math.max(7, org.settings.dataRetentionDays || 90);
  const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const cutoffDateStr = cutoffDate.toISOString().split('T')[0];
  const screenshotCutoffDate = new Date(Date.now() - SCREENSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const orgObjectId = new mongoose.Types.ObjectId(orgId.toString());

  const [screenshotStats, systemEventsCount, appCount, browserCount] = await Promise.all([
    Screenshot.aggregate([
      {
        $match: {
          organisationId: orgObjectId,
          timestamp: { $lt: screenshotCutoffDate },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalBytes: { $sum: '$fileSizeBytes' },
        },
      },
    ]),
    SystemEvent.countDocuments({
      organisationId: orgObjectId,
      eventTimestamp: { $lt: cutoffDate },
    }),
    AppActivity.countDocuments({
      organisationId: orgObjectId,
      date: { $lt: cutoffDateStr },
    }),
    BrowserActivity.countDocuments({
      organisationId: orgObjectId,
      date: { $lt: cutoffDateStr },
    }),
  ]);

  const scCount = screenshotStats[0]?.count || 0;
  const scBytes = screenshotStats[0]?.totalBytes || 0;

  return {
    retentionDays,
    cutoffDate: cutoffDate.toISOString(),
    counts: {
      screenshots: scCount,
      estimatedBytes: scBytes,
      estimatedMb: Number((scBytes / (1024 * 1024)).toFixed(2)),
      systemEvents: systemEventsCount,
      appActivities: appCount,
      browserActivities: browserCount,
    },
  };
}

// --------------------------------------------------------------------------
// 2. Execution: purge expired records and delete disk screenshots
// --------------------------------------------------------------------------
export async function purgeExpiredTenantData(
  orgId: string | mongoose.Types.ObjectId,
  triggeredBy?: { userId?: string; actorName?: string; actorEmail?: string }
): Promise<PurgeResult> {
  const org = await Organisation.findById(orgId);
  if (!org) {
    throw new Error('Organisation not found');
  }

  const retentionDays = Math.max(7, org.settings.dataRetentionDays || 90);
  const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const cutoffDateStr = cutoffDate.toISOString().split('T')[0];
  const screenshotCutoffDate = new Date(Date.now() - SCREENSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const orgObjectId = new mongoose.Types.ObjectId(orgId.toString());

  logger.info(`Starting data retention purge for tenant '${org.name}' (Screenshots: ${SCREENSHOT_RETENTION_DAYS}d, Other data: ${retentionDays}d)`);

  // A. Purge Screenshots older than 7 days from Spaces / Legacy Disk & DB
  const expiredScreenshots = await Screenshot.find({
    organisationId: orgObjectId,
    timestamp: { $lt: screenshotCutoffDate },
  }).lean();

  let bytesFreed = 0;
  let screenshotsDeleted = 0;
  const deletedScreenshotIds: mongoose.Types.ObjectId[] = [];

  for (const s of expiredScreenshots) {
    if (s.storageProvider === 'spaces' || isSpacesObjectKey(s.filePath)) {
      try {
        await deleteScreenshotFromSpaces(s.filePath);
        await deleteLocalScreenshotCopy(s.filePath);
        bytesFreed += s.fileSizeBytes || 0;
        deletedScreenshotIds.push(s._id as mongoose.Types.ObjectId);
      } catch (err) {
        logger.warn(`Retention purge: Could not delete screenshot ${s.filePath}: ${(err as Error).message}`);
      }
      continue;
    }

    if (s.filePath) {
      const fullPath = path.isAbsolute(s.filePath)
        ? s.filePath
        : path.join(process.cwd(), s.filePath);

      try {
        if (fs.existsSync(fullPath)) {
          await fs.promises.unlink(fullPath);
          bytesFreed += s.fileSizeBytes || 0;
        }
        deletedScreenshotIds.push(s._id as mongoose.Types.ObjectId);
      } catch (err) {
        logger.warn(`Retention purge: Could not unlink file ${fullPath}: ${(err as Error).message}`);
      }
    } else {
      deletedScreenshotIds.push(s._id as mongoose.Types.ObjectId);
    }
  }

  if (deletedScreenshotIds.length > 0) {
    const deleteRes = await Screenshot.deleteMany({ _id: { $in: deletedScreenshotIds } });
    screenshotsDeleted = deleteRes.deletedCount || 0;
  }

  // B. Purge Expired System Events
  const systemEventsRes = await SystemEvent.deleteMany({
    organisationId: orgObjectId,
    eventTimestamp: { $lt: cutoffDate },
  });

  // C. Purge Expired App Activities
  const appRes = await AppActivity.deleteMany({
    organisationId: orgObjectId,
    date: { $lt: cutoffDateStr },
  });

  // D. Purge Expired Browser Activities
  const browserRes = await BrowserActivity.deleteMany({
    organisationId: orgObjectId,
    date: { $lt: cutoffDateStr },
  });

  const mbFreed = Number((bytesFreed / (1024 * 1024)).toFixed(2));

  // E. Record Compliance Audit Log
  await logAuditEvent({
    organisationId: orgObjectId,
    userId: triggeredBy?.userId ? new mongoose.Types.ObjectId(triggeredBy.userId) : undefined,
    actorName: triggeredBy?.actorName || 'Retention Lifecycle Daemon',
    actorEmail: triggeredBy?.actorEmail || undefined,
    action: 'POLICY_RETENTION_PURGE' as any,
    category: 'policy',
    severity: 'info',
    resourceType: 'DataRetention',
    resourceId: org._id.toString(),
    description: `Automated retention purge executed for '${org.name}'. Purged ${screenshotsDeleted} screenshots (${mbFreed} MB freed), ${appRes.deletedCount} app activities, ${browserRes.deletedCount} browser logs, and ${systemEventsRes.deletedCount} system events older than ${retentionDays} days.`,
    details: {
      retentionDays,
      cutoffDate: cutoffDate.toISOString(),
      screenshotsDeleted,
      bytesFreed,
      mbFreed,
      systemEventsDeleted: systemEventsRes.deletedCount,
      appActivitiesDeleted: appRes.deletedCount,
      browserActivitiesDeleted: browserRes.deletedCount,
    },
  });

  const orgDisplayName = org.org_name || org.name || 'Organisation';
  logger.info(`Retention purge completed for '${orgDisplayName}': ${screenshotsDeleted} screenshots (${mbFreed} MB), ${systemEventsRes.deletedCount} system events.`);

  return {
    organisationId: org._id.toString(),
    organisationName: orgDisplayName,
    retentionDays,
    cutoffDate: cutoffDate.toISOString(),
    purged: {
      screenshots: screenshotsDeleted,
      bytesFreed,
      mbFreed,
      systemEvents: systemEventsRes.deletedCount || 0,
      appActivities: appRes.deletedCount || 0,
      browserActivities: browserRes.deletedCount || 0,
    },
  };
}

// --------------------------------------------------------------------------
// 3. Batch Lifecycle for all active organisations
// --------------------------------------------------------------------------
export async function runAllTenantRetentionJobs(): Promise<PurgeResult[]> {
  const activeOrgs = await Organisation.find({ status: 'active' }).lean();
  logger.info(`Running scheduled retention lifecycle across ${activeOrgs.length} tenant(s)...`);

  const results: PurgeResult[] = [];
  for (const org of activeOrgs) {
    try {
      const res = await purgeExpiredTenantData(org._id);
      results.push(res);
    } catch (err) {
      logger.error(`Error executing retention job for tenant ${org.name}:`, err);
    }
  }
  return results;
}

// --------------------------------------------------------------------------
// 4. Background Cron Scheduler (Runs every 24 hours)
// --------------------------------------------------------------------------
export function startRetentionCron(intervalMs: number = 24 * 60 * 60 * 1000): void {
  if (cronTimer) {
    clearInterval(cronTimer);
  }

  logger.info(`Data Retention background scheduler initialized (Interval: ${Math.round(intervalMs / 3600000)}h).`);

  // Delay initial run by 60 seconds after server boot
  setTimeout(() => {
    runAllTenantRetentionJobs().catch((err) => {
      logger.error('Initial retention job run failed:', err);
    });
  }, 60000);

  cronTimer = setInterval(() => {
    runAllTenantRetentionJobs().catch((err) => {
      logger.error('Scheduled retention lifecycle run failed:', err);
    });
  }, intervalMs);

  cronTimer.unref?.();
}

export function stopRetentionCron(): void {
  if (cronTimer) {
    clearInterval(cronTimer);
    cronTimer = null;
    logger.info('Data Retention background scheduler stopped.');
  }
}
